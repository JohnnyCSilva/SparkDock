/**
 * System work that runs whether or not its tiles are on the dock (loaded at start-up, see
 * src/core/background.ts): new notifications shown as toasts above the dock.
 */
import { startNotificationToasts } from "./notifications/toasts";

startNotificationToasts();
