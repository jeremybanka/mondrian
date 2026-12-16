// SPDX-License-Identifier: MPL-2.0
import { createHash } from "node:crypto"
export const lines = (...rows: string[]) => rows.join("\r") + "\r"
export function uuid(key: string) {
	const h = createHash("sha256").update(key).digest("hex")
	return [
		h.slice(0, 8),
		h.slice(8, 12),
		"4" + h.slice(13, 16),
		"8" + h.slice(17, 20),
		h.slice(20, 32),
	].join("-")
}
