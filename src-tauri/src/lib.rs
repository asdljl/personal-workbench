use std::sync::atomic::{AtomicBool, AtomicU8, Ordering};
use std::sync::Mutex;
use tauri::{
    menu::{Menu, MenuItem},
    tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent},
    AppHandle, Emitter, Manager, WindowEvent,
};
use tauri_plugin_global_shortcut::{Code, GlobalShortcutExt, Modifiers, Shortcut, ShortcutState};
use tauri_plugin_notification::NotificationExt;
use tauri_plugin_sql::{Migration, MigrationKind};

/// 关闭窗口的行为：0 = 每次询问，1 = 最小化到托盘，2 = 直接退出
static CLOSE_MODE: AtomicU8 = AtomicU8::new(0);

/// 首次隐藏到托盘时提示一次，避免用户以为应用被关掉了
static TRAY_HINT_SHOWN: AtomicBool = AtomicBool::new(false);

/// 当前生效的快速添加快捷键，用户改键时先注销旧的
static CURRENT_SHORTCUT: Mutex<Option<Shortcut>> = Mutex::new(None);

const TRAY_ID: &str = "main-tray";
const TRAY_TITLE: &str = "个人工作台 · 游戏活动管理";

/// 注册（或替换）快速添加任务的全局快捷键
fn apply_quick_add_shortcut(app: &AppHandle, shortcut: Shortcut) -> Result<(), String> {
    let manager = app.global_shortcut();

    if let Some(previous) = CURRENT_SHORTCUT.lock().map_err(|e| e.to_string())?.take() {
        let _ = manager.unregister(previous);
    }

    let handle = app.clone();
    manager
        .on_shortcut(shortcut, move |_app, _shortcut, event| {
            if event.state == ShortcutState::Pressed {
                show_main_window(&handle);
                let _ = handle.emit("app://quick-add-task", ());
            }
        })
        .map_err(|e| format!("快捷键注册失败（可能被其他程序占用）：{e}"))?;

    *CURRENT_SHORTCUT.lock().map_err(|e| e.to_string())? = Some(shortcut);
    Ok(())
}

/// 前端在启动与修改快捷键时调用
#[tauri::command]
fn register_quick_add_shortcut(app: AppHandle, shortcut: String) -> Result<(), String> {
    let parsed: Shortcut = shortcut
        .parse()
        .map_err(|e| format!("快捷键格式不正确：{e}"))?;
    apply_quick_add_shortcut(&app, parsed)
}

/// 数据库迁移表：只追加，不修改已发布版本的 SQL。
/// schema 与 `src-tauri/migrations/001_init.sql` 一一对应，前端只负责读写数据，不建表。
fn migrations() -> Vec<Migration> {
    vec![
        Migration {
            version: 1,
            description: "init_schema",
            sql: include_str!("../migrations/001_init.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 2,
            description: "business_icon_and_webhook",
            sql: include_str!("../migrations/002_webhook_and_business_icon.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 3,
            description: "business_fields_and_activity_statuses",
            sql: include_str!("../migrations/003_business_fields_and_statuses.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 4,
            description: "activity_template_ids_multi_select",
            sql: include_str!("../migrations/004_activity_template_ids.sql"),
            kind: MigrationKind::Up,
        },
        Migration {
            version: 5,
            description: "activity_phase_periods",
            sql: include_str!("../migrations/005_activity_phases.sql"),
            kind: MigrationKind::Up,
        },
    ]
}

fn show_main_window(app: &AppHandle) {
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.show();
        let _ = window.set_focus();
    }
}

/// 托盘：左键点图标恢复窗口，右键菜单提供「打开工作台 / 退出应用」。
fn setup_tray(app: &AppHandle) -> tauri::Result<()> {
    let open = MenuItem::with_id(app, "open", "打开工作台", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "退出应用", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&open, &quit])?;

    let mut builder = TrayIconBuilder::with_id(TRAY_ID)
        .menu(&menu)
        .show_menu_on_left_click(false)
        .tooltip(TRAY_TITLE)
        .on_menu_event(|app, event| match event.id.as_ref() {
            "open" => show_main_window(app),
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click {
                button: MouseButton::Left,
                button_state: MouseButtonState::Up,
                ..
            } = event
            {
                show_main_window(tray.app_handle());
            }
        });

    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }

    builder.build(app)?;
    Ok(())
}

/// 前端同步「关闭窗口时」的偏好，供原生关闭事件判断
#[tauri::command]
fn set_close_behavior(mode: String) {
    let value = match mode.as_str() {
        "tray" => 1,
        "quit" => 2,
        _ => 0,
    };
    CLOSE_MODE.store(value, Ordering::SeqCst);
}

/// 用户在「关闭确认」弹窗里做出选择后执行
#[tauri::command]
fn apply_close_choice(app: AppHandle, choice: String) -> Result<(), String> {
    if choice == "quit" {
        app.exit(0);
        return Ok(());
    }
    if let Some(window) = app.get_webview_window("main") {
        window.hide().map_err(|e| e.to_string())?;
    }
    Ok(())
}

/// Webhook 推送：走 Rust 侧 reqwest，避免 WebView 的 CORS 与 URL 作用域限制
#[tauri::command]
async fn post_webhook(url: String, payload: serde_json::Value) -> Result<(), String> {
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(10))
        .build()
        .map_err(|e| e.to_string())?;

    let response = client
        .post(&url)
        .header("Content-Type", "application/json")
        .json(&payload)
        .send()
        .await
        .map_err(|e| e.to_string())?;

    if !response.status().is_success() {
        return Err(format!("对方返回 HTTP {}", response.status().as_u16()));
    }
    Ok(())
}

/// 托盘图标角标：有未读时换成带红点的图标，并把数量写进 tooltip
#[tauri::command]
fn set_unread_badge(app: AppHandle, count: u32) -> Result<(), String> {
    let tray = app.tray_by_id(TRAY_ID).ok_or("托盘未初始化")?;

    if count > 0 {
        let icon = tauri::image::Image::from_bytes(include_bytes!("../icons/tray-badged.png"))
            .map_err(|e| e.to_string())?;
        tray.set_icon(Some(icon)).map_err(|e| e.to_string())?;
        let _ = tray.set_tooltip(Some(format!("{TRAY_TITLE} · {count} 条未读")));
    } else {
        if let Some(icon) = app.default_window_icon() {
            tray.set_icon(Some(icon.clone())).map_err(|e| e.to_string())?;
        }
        let _ = tray.set_tooltip(Some(TRAY_TITLE));
    }
    Ok(())
}

/// 应用入口：注册 SQLite（含迁移）、桌面通知、自动更新、开机自启与托盘。
#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        // 单实例守卫必须最先注册：重复启动时只激活已有窗口，避免两个进程写同一份 SQLite
        .plugin(tauri_plugin_single_instance::init(|app, _argv, _cwd| {
            show_main_window(app);
        }))
        .plugin(
            tauri_plugin_sql::Builder::default()
                .add_migrations("sqlite:workbench.db", migrations())
                .build(),
        )
        .plugin(tauri_plugin_notification::init())
        .plugin(
            tauri_plugin_autostart::Builder::new()
                // 开机启动带参数，界面不抢焦点，直接收进托盘
                .arg("--autostart")
                .build(),
        )
        .plugin(
            tauri_plugin_log::Builder::new()
                .level(log::LevelFilter::Info)
                .level_for("tauri_plugin_updater", log::LevelFilter::Debug)
                .level_for("sqlx", log::LevelFilter::Warn)
                .targets([
                    tauri_plugin_log::Target::new(tauri_plugin_log::TargetKind::LogDir {
                        file_name: Some("workbench".into()),
                    }),
                    tauri_plugin_log::Target::new(tauri_plugin_log::TargetKind::Stdout),
                ])
                .build(),
        )
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .plugin(tauri_plugin_shell::init())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .invoke_handler(tauri::generate_handler![
            set_close_behavior,
            apply_close_choice,
            set_unread_badge,
            post_webhook,
            register_quick_add_shortcut
        ])
        .setup(|app| {
            let from_autostart = std::env::args().any(|arg| arg == "--autostart");

            if let Some(window) = app.get_webview_window("main") {
                let _ = window.set_title(TRAY_TITLE);
                if from_autostart {
                    let _ = window.hide();
                }
            }

            setup_tray(app.handle())?;

            // 先注册默认快捷键，前端读到用户偏好后会覆盖
            let default_shortcut =
                Shortcut::new(Some(Modifiers::CONTROL | Modifiers::ALT), Code::KeyN);
            if let Err(err) = apply_quick_add_shortcut(app.handle(), default_shortcut) {
                log::warn!("默认快捷键注册失败：{err}");
            }

            Ok(())
        })
        // 关闭窗口默认不退出：按用户偏好询问 / 收进托盘 / 直接退出
        .on_window_event(|window, event| {
            if let WindowEvent::CloseRequested { api, .. } = event {
                api.prevent_close();

                match CLOSE_MODE.load(Ordering::SeqCst) {
                    // 直接退出
                    2 => window.app_handle().exit(0),
                    // 最小化到托盘
                    1 => {
                        let _ = window.hide();
                        if !TRAY_HINT_SHOWN.swap(true, Ordering::SeqCst) {
                            let _ = window
                                .app_handle()
                                .notification()
                                .builder()
                                .title("个人工作台仍在后台运行")
                                .body("提醒会继续触发。右键托盘图标可重新打开或退出应用。")
                                .show();
                        }
                    }
                    // 每次询问：保持窗口可见，交给前端弹窗
                    _ => {
                        let _ = window.emit("app://close-requested", ());
                        let _ = window.set_focus();
                    }
                }
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
