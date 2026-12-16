// SPDX-License-Identifier: MPL-2.0
import { sha256 } from "@noble/hashes/sha2.js"
import { bytesToHex } from "@noble/hashes/utils.js"
export const lines = (...rows: string[]) => rows.join("\r") + "\r"
export function uuid(key: string) {
	const h = bytesToHex(sha256(new TextEncoder().encode(key)))
	return [
		h.slice(0, 8),
		h.slice(8, 12),
		"4" + h.slice(13, 16),
		"8" + h.slice(17, 20),
		h.slice(20, 32),
	].join("-")
}
