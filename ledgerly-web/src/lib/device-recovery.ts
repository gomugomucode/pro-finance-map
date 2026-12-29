import {
  decryptRecovery,
  exportRecovery,
  restoreRecovery,
  type RecoveryKind,
} from "./offline-recovery";
import { z } from "zod";
const prefix = "ledgerly:encrypted-recovery:v1:";
function checkpointKey(user: string, business: string) {
  return prefix + z.string().uuid().parse(user) + ":" + z.string().uuid().parse(business);
}
export function hasDeviceCheckpoint(storage: Storage, user: string, business: string) {
  return storage.getItem(checkpointKey(user, business)) !== null;
}
export async function saveDeviceCheckpoint(
  session: Storage,
  device: Storage,
  user: string,
  business: string,
  allowed: readonly RecoveryKind[],
  pass: string,
  replace = false,
  active = () => true,
) {
  const key = checkpointKey(user, business);
  const before = device.getItem(key);
  if (before !== null && !replace)
    throw new Error("A device checkpoint already exists. Restore or remove it first.");
  const encrypted = await exportRecovery(session, user, business, allowed, pass);
  if (!active()) throw new Error("Workspace changed. Checkpoint not saved.");
  if (device.getItem(key) !== before) throw new Error("Device checkpoint changed in another tab.");
  device.setItem(key, encrypted);
}
export async function restoreDeviceCheckpoint(
  session: Storage,
  device: Storage,
  user: string,
  business: string,
  allowed: readonly RecoveryKind[],
  pass: string,
  active = () => true,
) {
  const key = checkpointKey(user, business);
  const encrypted = device.getItem(key);
  if (encrypted === null) throw new Error("No encrypted device checkpoint.");
  const data = await decryptRecovery(encrypted, user, business, allowed, pass);
  if (!active() || device.getItem(key) !== encrypted)
    throw new Error("Workspace or checkpoint changed.");
  // Keep the encrypted copy until the user explicitly removes it; replay uses original IDs.
  return restoreRecovery(session, data, user, business, allowed);
}
export function removeDeviceCheckpoint(device: Storage, user: string, business: string) {
  device.removeItem(checkpointKey(user, business));
}
