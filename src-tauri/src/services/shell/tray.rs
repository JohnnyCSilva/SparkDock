use tauri::menu::{IsMenuItem, Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Wry};

use crate::events;

pub fn create(app: &AppHandle) -> tauri::Result<()> {
    let show = MenuItem::with_id(app, "sparkdock-show", "Show SparkDock", true, None::<&str>)?;
    let widgets = MenuItem::with_id(app, "sparkdock-widgets", "Widgets…", true, None::<&str>)?;
    let settings = MenuItem::with_id(app, "sparkdock-settings", "Settings", true, None::<&str>)?;
    let separator = PredefinedMenuItem::separator(app)?;
    let quit = MenuItem::with_id(app, "sparkdock-quit", "Quit SparkDock", true, None::<&str>)?;
    let items: [&dyn IsMenuItem<Wry>; 5] = [&show, &widgets, &settings, &separator, &quit];
    let menu = Menu::with_items(app, &items)?;

    let mut builder = TrayIconBuilder::<Wry>::with_id("sparkdock")
        .tooltip("SparkDock")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app: &AppHandle, event| match event.id().0.as_str() {
            "sparkdock-show" => super::show_main(app),
            "sparkdock-widgets" => {
                super::show_main(app);
                events::emit(app, "shell", "open-panel", "widgets");
            }
            "sparkdock-settings" => {
                super::show_main(app);
                events::emit(app, "shell", "open-panel", "settings");
            }
            "sparkdock-quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event {
                super::show_main(tray.app_handle());
            }
        });
    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }
    builder.build(app)?;
    Ok(())
}
