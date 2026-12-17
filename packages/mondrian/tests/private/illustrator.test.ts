import { runInNewContext } from "node:vm"
import { expect, it } from "vite-plus/test"
import {
	coastalGarden,
	coastalGardenPdf,
	coastalGardenScript,
} from "../../examples/coastal-garden.ts"
import { parsePdf, rgb, validatePdf } from "../../src/index.ts"
import {
	roundedClips,
	compoundClips,
} from "../../examples/illustrator-vector-clips.ts"
import { compoundProof } from "../../examples/illustrator-from-pdf.ts"
import {
	artworkFromPdf,
	serializeIllustratorScript,
} from "../../src/illustrator.ts"
import { readPdf } from "../../src/testing.ts"

// Record native calls rather than matching the source of the generated program.
function execute(source: string, installed = "DejaVuSans") {
	const alerts: string[] = []
	const shapes: object[] = []
	const frames: { contents: string }[] = []
	const groups: object[] = []
	const selections: object[][] = []
	const boards = [{ artboardRect: [-306, 336, 306, -336] }]
	const layers: ReturnType<typeof container>[] = []
	function container(typename: string) {
		return {
			typename,
			compoundPathItems: {
				add(): object {
					const item = container("CompoundPathItem")
					groups.push(item)
					return item
				},
			},
			groupItems: {
				add(): object {
					const group = container("GroupItem")
					groups.push(group)
					return group
				},
			},
			pathItems: {
				rectangle(top: number, left: number, width: number, height: number) {
					const shape = { top, left, width, height }
					shapes.push(shape)
					return shape
				},
				add() {
					const shape = {
						pathPoints: [] as object[],
						setEntirePath(points: number[][]) {
							this.pathPoints = points.map((anchor) => ({ anchor }))
						},
					}
					shapes.push(shape)
					return shape
				},
			},
		}
	}
	function makeFrame(geometry: object) {
		const frame = {
			...geometry,
			contents: "",
			textRange: { characterAttributes: {}, paragraphAttributes: {} },
			parent: undefined as object | undefined,
			move(parent: object) {
				this.parent = parent
			},
			remove() {
				frames.splice(frames.indexOf(this), 1)
			},
			get width() {
				return this.contents.length * 8
			},
			set anchor(_value: unknown) {
				throw new Error("Not implemented")
			},
		}
		frames.push(frame)
		return frame
	}
	function layer() {
		const item = container("Layer")
		layers.unshift(item)
		return item
	}
	layer()
	const doc = {
		selection: null as object[] | null,
		artboards: Object.assign(boards, {
			add(artboardRect: number[]) {
				const board = { artboardRect }
				boards.push(board)
				return board
			},
		}),
		layers: Object.assign(layers, { add: layer }),
		textFrames: {
			pointText(point: number[]) {
				return makeFrame({ point })
			},
			areaText(box: object) {
				expect(shapes.pop()).toBe(box)
				return makeFrame({ box })
			},
		},
	}
	const app = {
		coordinateSystem: "user",
		executeMenuCommand(command: string) {
			expect(command).toBe("makeMask")
			const selected = doc.selection!
			selections.push(selected)
			const group = { ...container("GroupItem"), clipped: true }
			groups.push(group)
			for (const entry of selected) Object.assign(entry, { parent: group })
		},
		documents: { add: () => doc },
		redraw() {},
		textFonts: {
			getByName(name: string) {
				if (name !== installed) throw new Error("unavailable")
				return { name }
			},
		},
	}
	expect(source).toMatch(/^#target illustrator\n/u)
	expect(source).not.toMatch(/[^\x20-\x7e\n]/u)
	runInNewContext(source.slice(source.indexOf("\n")), {
		app,
		alert: (message: string) => alerts.push(message),
		RGBColor: class {},
		GrayColor: class {},
		CoordinateSystem: { DOCUMENTCOORDINATESYSTEM: "document" },
		DocumentColorSpace: { RGB: "rgb" },
		StrokeCap: { ROUNDENDCAP: "round" },
		Justification: { LEFT: "left", CENTER: "center", RIGHT: "right" },
		FirstBaselineType: { BASELINEFIXED: "fixed" },
		ElementPlacement: { PLACEATBEGINNING: "front" },
	})
	expect(app.coordinateSystem).toBe("user")
	return { alerts, boards, frames, layers, groups, shapes, selections }
}

it("builds unpainted JSX masks above the children, preserving handles and winding", () => {
	for (const [art, rules] of [
		[roundedClips(), [false, false]],
		[compoundClips(), [true, false, false]],
	] as const) {
		const { groups, shapes, alerts, selections } = execute(
			serializeIllustratorScript(art),
		)
		expect(alerts).toEqual([])
		const multi = rules.length === 3
		expect(selections).toHaveLength(multi ? 3 : 0)
		for (const selection of selections)
			expect(selection).toMatchObject([
				{ name: "Panel" },
				{ name: "Stripe" },
				{ typename: "CompoundPathItem" },
			])
		const masks = shapes.filter(
			(s) => "evenodd" in s && "filled" in s && !s.filled,
		)
		expect(masks).toMatchObject(
			rules.map((evenodd) => ({
				...(multi ? {} : { clipping: true }),
				closed: true,
				filled: false,
				stroked: false,
				evenodd,
			})),
		)
		expect(groups.filter((g) => "clipped" in g)).toHaveLength(rules.length)
		expect(masks[0]).toHaveProperty(
			"pathPoints.0.leftDirection",
			[-280.62741699796953, -316],
		)
	}
	const art = roundedClips()
	const matrix = execute(
		serializeIllustratorScript({
			...art,
			layers: [
				{
					name: "Legacy",
					items: [
						{
							kind: "group",
							clip: [10, 2, 4, 20, 30, 40],
							items: art.layers[0]!.items,
						},
					],
				},
			],
		}),
	)
	expect(matrix.alerts).toEqual([])
	expect(matrix.shapes.at(-1)).toMatchObject({
		closed: true,
		clipping: true,
		pathPoints: [
			{ anchor: [-276, -296] },
			{ anchor: [-266, -294] },
			{ anchor: [-262, -274] },
			{ anchor: [-272, -276] },
		],
	})
})

it("aligns JSX area paragraphs without inserting a space after a zero-width boundary", () => {
	const items = (["left", "center", "right"] as const).map((align) => ({
		kind: "areaText" as const,
		align,
		at: [10, 60] as const,
		width: 44,
		height: 60,
		firstBaseline: 14,
		font: "DejaVuSans",
		size: 12,
		fill: rgb(0, 0, 0),
		leading: 16,
		flow: "reflow" as const,
		lines: ["well-\u200b", "known", "title"],
	}))
	const { frames, alerts } = execute(
		serializeIllustratorScript({
			artboards: coastalGarden.artboards,
			layers: [{ name: "Text", items }],
		}),
	)
	expect(alerts).toEqual([])
	expect(frames).toMatchObject(
		items.map(({ align }) => ({
			contents: "well-\u200bknown title",
			textRange: {
				paragraphAttributes: { justification: align, hyphenation: false },
			},
		})),
	)
})

it("creates editable Coastal Garden artwork in the same order and at the same baselines as the proof", async () => {
	const source = coastalGardenScript()
	expect(coastalGardenScript()).toBe(source)
	const { alerts, frames, layers, shapes } = execute(source)
	expect(alerts).toEqual([])
	expect(layers.slice()).toMatchObject([
		{ name: "Typography" },
		{ name: "Illustration" },
		{ name: "Paper" },
	])
	expect(shapes).toHaveLength(19)
	expect(shapes[2]).toMatchObject({
		name: "Sun",
		closed: true,
		pathPoints: [
			{
				anchor: [179, 77],
				leftDirection: [179, 56],
				rightDirection: [179, 98],
			},
			{ anchor: [141, 115] },
			{ anchor: [103, 77] },
			{ anchor: [141, 39], rightDirection: [162, 39] },
		],
	})
	expect(shapes[6]).toMatchObject({
		name: "Stem 1",
		strokeCap: "round",
		strokeWidth: 1.2,
		filled: false,
	})
	const bytes = coastalGardenPdf()
	expect(validatePdf(parsePdf(bytes))).toEqual([])
	const lines = (await readPdf(bytes)).pages[0]!.text.trim().split(/\r?\n/u)
	expect(frames.map((frame) => frame.contents)).toEqual([
		...lines.slice(0, 4),
		lines.slice(4).join(" "),
	])
	expect(frames[1]).toMatchObject({ name: "Title", point: [-258, 218] })
	expect(frames[4]).toMatchObject({
		name: "Planting advice",
		box: { left: -254, top: -167, width: 422, height: 112 },
		firstBaselineMin: 16,
		firstBaseline: "fixed",
		textRange: {
			characterAttributes: {
				size: 17,
				leading: 25,
				autoLeading: false,
				textFont: { name: "DejaVuSans" },
			},
		},
	})
})

it("fits a substitute font, removes the probe and reports the substitution once", () => {
	const result = execute(coastalGardenScript(), "ArialMT")
	expect(result.alerts).toEqual(["Substituted fonts:\nDejaVuSans -> ArialMT"])
	expect(result.frames).toHaveLength(5)
	expect(result.frames[4]).toMatchObject({ box: { width: 384 } })
	const missing = execute(serializeIllustratorScript(coastalGarden), "ArialMT")
	expect(missing.alerts[0]).toMatch(
		/partial document is open.*\n.*Missing Illustrator font: DejaVuSans/u,
	)
})

it("uses artboard-local coordinates, nested groups and one fixed frame with safely quoted text", () => {
	const literal = '"); alert("oops"); // 🌱\u2028\\'
	const source = serializeIllustratorScript({
		artboards: [
			...coastalGarden.artboards,
			{ name: "Second", width: 200, height: 100 },
		],
		layers: [
			{
				name: "Copy",
				visible: false,
				locked: true,
				items: [
					{
						kind: "group",
						name: "Notes",
						artboard: 1,
						items: [
							{
								kind: "areaText",
								at: [10, 70],
								width: 180,
								height: 60,
								firstBaseline: 10,
								font: "DejaVuSans",
								size: 10,
								leading: 14,
								fill: rgb(0, 0, 0),
								flow: "fixed",
								lines: [literal, "More"],
							},
						],
					},
				],
			},
		],
	})
	const result = execute(source)
	expect(result.alerts).toEqual([])
	expect(result.boards[1]).toMatchObject({
		name: "Second",
		artboardRect: [342, 336, 542, 236],
	})
	expect(result.layers[0]).toMatchObject({ visible: false, locked: true })
	expect(result.frames).toHaveLength(1)
	expect(result.frames[0]).toMatchObject({
		contents: literal + "\rMore",
		box: { left: 352, top: 316 },
		parent: { name: "Notes" },
	})
})

it("creates one script compound item per painted path with shared appearance", () => {
	const { alerts, shapes, groups } = execute(
		serializeIllustratorScript(artworkFromPdf(compoundProof())),
		"ArialMT",
	)
	expect(alerts).toEqual([])
	expect(groups).toHaveLength(2)
	expect(shapes).toHaveLength(5)
	expect(shapes[1]).toMatchObject({
		evenodd: false,
		filled: true,
		stroked: true,
		strokeWidth: 2,
	})
	expect(shapes[3]).toMatchObject({
		evenodd: true,
		filled: true,
		stroked: true,
		strokeWidth: 2,
	})
})
