import { startTimerScheduler } from "./timer/store";
import { startTodoHotkey } from "./todos/hotkey";
import { startTodoReminders } from "./todos/store";

startTimerScheduler();

startTodoReminders();
startTodoHotkey();
