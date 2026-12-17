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

// AI11 text uses a Latin-1 byte string wrapped after encoding. Illustrator's
// AI12 profile records start a new comment for every 80 source bytes, even
// when zero groups contract to "z". Keep large profiles in byte buffers.
export function encode85(data: string | Uint8Array) {
	const binary = typeof data !== "string"
	const out = new Uint8Array(
		Math.ceil(data.length / 4) * 5 +
			(binary ? 2 * Math.ceil(data.length / 80) : 0),
	)
	let pos = 0
	for (let i = 0; i < data.length; i += 4) {
		if (binary && i % 80 === 0) {
			if (i) out[pos++] = 13
			out[pos++] = 37 // %
		}
		const size = Math.min(4, data.length - i)
		let n = 0
		for (let j = 0; j < 4; j++)
			n =
				n * 256 +
				(j >= size ? 0 : binary ? data[i + j]! : data.charCodeAt(i + j))
		if (size === 4 && n === 0) {
			out[pos++] = 122 // z
			continue
		}
		for (let j = 4; j >= 0; j--) {
			out[pos + j] = (n % 85) + 33
			n = Math.floor(n / 85)
		}
		pos += size + 1
	}
	return out.subarray(0, pos)
}
