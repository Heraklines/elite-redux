import { encodeSavePayload } from "#utils/save-codec";

/** Request/response shapes for the save-compression worker (see `encryptAsync` in data.ts). */
interface SaveJob {
  id: number;
  data: string;
  bypassLogin: boolean;
  key: string;
}

const ctx = self as unknown as {
  onmessage: ((e: { data: SaveJob }) => void) | null;
  postMessage(message: { id: number; result: string | null }): void;
};

ctx.onmessage = ({ data: { id, data, bypassLogin, key } }) => {
  let result: string | null = null;
  try {
    result = encodeSavePayload(data, bypassLogin, key);
  } catch {
    // null tells the main thread to redo the encode synchronously and surface the real error there.
  }
  ctx.postMessage({ id, result });
};
