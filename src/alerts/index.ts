import { runsBackground } from "../widgets/productivity/shared/env";
import { mountAlertHost } from "./AlertHost";

export { notify, dismissKey, updateAlertImage } from "./alerts";

export function startAlerts() {
  if (runsBackground) mountAlertHost();
}
