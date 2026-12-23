import { AES } from "crypto-js";
import { compressToBase64 } from "lz-string";

/**
 * Marker prefixing a COMPRESSED save payload (#629/#631). The client used to
 * write the save to localStorage uncompressed (AES- or base64-encoded JSON, which
 * INFLATES it), while the cloud worker gzips ~12x, so big saves (large egg
 * backlogs) blew the ~5MB localStorage quota ("save too large, e.g. too many
 * eggs"). We now LZ-compress the JSON before the existing transport (AES for
 * logged-in, base64 for guest). The marker lets `decrypt` tell a compressed
 * payload from a legacy plaintext one, so existing saves keep loading and only
 * re-compress on their next write. ":" is not a base64 character, so a legacy
 * base64/AES blob can never begin with this prefix.
 */
export const SAVE_COMPRESS_PREFIX = "LZ1:";

/**
 * The pure save encoder shared by the main-thread `encrypt` and the save Web Worker, so both
 * produce the same format. Imports only lz-string and crypto-js so the worker bundle stays tiny.
 * @param key - AES key, passed in (the worker must not import app constants)
 */
export function encodeSavePayload(data: string, bypassLogin: boolean, key: string): string {
  // The compressed payload is ASCII base64, safe through both btoa and crypto-js's UTF-8 AES.
  const payload = SAVE_COMPRESS_PREFIX + compressToBase64(data);
  return bypassLogin ? payload : AES.encrypt(payload, key).toString();
}
