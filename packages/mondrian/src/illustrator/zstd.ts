// SPDX-License-Identifier: MPL-2.0
import { concatBytes } from "@noble/hashes/utils.js"

// The one-shot WASM encoder writes a known content size. Match the native
// writer's size-less frame without changing the compressed blocks. See
// RFC 8878 §3.1.1.1. The encoder uses neither a dictionary nor a checksum.
function withoutContentSize(frame: Uint8Array, size: number) {
	const descriptor = frame[4]!
	if ((descriptor & 0x1f) !== 0)
		throw new Error("Unexpected Zstandard frame flags")
	const singleSegment = (descriptor & 0x20) !== 0
	const sizeFlag = descriptor >>> 6
	if (!singleSegment && !sizeFlag) return frame
	const sizeBytes = 1 << sizeFlag
	// A single segment implicitly uses the entire input as its window.
	// Round up to a power of two, with the format's 1 KiB minimum.
	const window = singleSegment
		? Math.max(0, Math.ceil(Math.log2(size)) - 10) << 3
		: frame[5]!
	const blocks = frame.subarray((singleSegment ? 5 : 6) + sizeBytes)
	return concatBytes(frame.subarray(0, 4), new Uint8Array([0, window]), blocks)
}

export async function compressIllustratorData(
	data: Uint8Array,
): Promise<Uint8Array> {
	// Both the dynamic import and Zstd.load() share their pending work.
	// One-shot compression avoids interleaving mutable streaming sessions.
	const { Zstd } = await import("@hpcc-js/wasm-zstd")
	const codec = await Zstd.load()
	return withoutContentSize(codec.compress(data, 3), data.length)
}
