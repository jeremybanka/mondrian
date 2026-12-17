// SPDX-License-Identifier: MPL-2.0
import type { ArtworkDocument, ArtworkItem } from "./artwork.ts"
import { validateArtwork } from "./artwork.ts"

export interface IllustratorScriptOptions {
	/** In order of preference, used only if the requested PostScript name is missing. */
	readonly fallbackFonts?: readonly string[]
}

// ExtendScript is ES3. Keep the interpreter independent of the TypeScript build
// target and minifier. Pass data as an ASCII literal, never as script source.
const script = String.raw`#target illustrator
(function (artwork, fallbackFonts) {
    var doc;
    var origin;
    var substitutions = [];
    var fonts = [];

    function point(pair) {
        return [origin[0] + pair[0], origin[3] + pair[1]];
    }

    function rgb(paint) {
        if (paint.space === "DeviceGray") {
            var gray = new GrayColor();
            gray.gray = 100 * (1 - paint.components[0]);
            return gray;
        }
        var color = new RGBColor();
        color.red = paint.components[0] * 255;
        color.green = paint.components[1] * 255;
        color.blue = paint.components[2] * 255;
        return color;
    }

    function resolveFont(name) {
        var i;
        for (i = 0; i < fonts.length; i++) {
            if (fonts[i].requested === name) return fonts[i].face;
        }
        var candidates = [name].concat(fallbackFonts);
        for (i = 0; i < candidates.length; i++) {
            var face;
            try {
                face = app.textFonts.getByName(candidates[i]);
            } catch (missing) {
                continue;
            }
            if (face) {
                fonts.push({ requested: name, face: face });
                if (i > 0) substitutions.push(name + " -> " + candidates[i]);
                return face;
            }
        }
        throw new Error("Missing Illustrator font: " + name);
    }

    function rectangle(parent, at, width, height) {
        var corner = point(at);
        return parent.pathItems.rectangle(corner[1] + height, corner[0], width, height);
    }

    function path(parent, spec) {
        var shape = parent.pathItems.add();
        var anchors = [];
        var i;
        for (i = 0; i < spec.points.length; i++) {
            anchors.push(point(spec.points[i].at));
        }
        shape.setEntirePath(anchors);
        shape.closed = spec.closed;
        for (i = 0; i < anchors.length; i++) {
            var vertex = spec.points[i];
            var handle = shape.pathPoints[i];
            if (vertex.incoming) handle.leftDirection = point(vertex.incoming);
            if (vertex.outgoing) handle.rightDirection = point(vertex.outgoing);
        }
        return shape;
    }

    function compound(parent, spec) {
        var group = parent.compoundPathItems.add();
        var first = path(group, spec);
        for (var i = 0; i < spec.subpaths.length; i++) path(group, spec.subpaths[i]);
        return { item: group, first: first };
    }

    // GroupItem.clipped rejects a CompoundPathItem at the top (error 9046).
    // Run Illustrator's Make Clipping Mask on just this group's siblings.
    function compoundClip(parent, spec) {
        var members = [];
        for (var i = 0; i < spec.items.length; i++) members.push(draw(parent, spec.items[i]));
        var mask = compound(parent, spec.clip);
        mask.first.filled = mask.first.stroked = false;
        mask.first.evenodd = spec.clip.fillRule === "evenodd";
        members.push(mask.item);
        doc.selection = members;
        app.executeMenuCommand("makeMask");
        var group = mask.item.parent;
        doc.selection = null;
        if (group.typename !== "GroupItem" || !group.clipped)
            throw new Error("Illustrator did not create a compound clipping group");
        return group;
    }

    function clipGroup(item, spec) {
        var mask;
        if (spec.points) {
            mask = path(item, spec);
            mask.evenodd = spec.fillRule === "evenodd";
        } else {
            var m = spec;
            mask = item.pathItems.add();
            mask.setEntirePath([point([m[4],m[5]]),point([m[4]+m[0],m[5]+m[1]]),
                point([m[4]+m[0]+m[2],m[5]+m[1]+m[3]]),point([m[4]+m[2],m[5]+m[3]])]);
            mask.closed = true;
        }
        mask.filled = mask.stroked = false;
        mask.clipping = true;
        item.clipped = true;
    }

    function paint(shape, spec) {
        if (spec.fillRule || spec.subpaths) shape.evenodd = spec.fillRule === "evenodd";
        shape.filled = !!spec.fill;
        shape.stroked = !!spec.stroke;
        if (spec.fill) shape.fillColor = rgb(spec.fill);
        if (spec.stroke) {
            shape.strokeColor = rgb(spec.stroke.color);
            shape.strokeWidth = spec.stroke.width;
            var cap = spec.stroke.cap;
            shape.strokeCap = cap === "round" ? StrokeCap.ROUNDENDCAP :
                cap === "square" ? StrokeCap.PROJECTINGENDCAP : StrokeCap.BUTTENDCAP;
        }
    }

    function separator(spec, line) {
        return spec.flow === "fixed" ? "\r" : /\u200b$/.test(line) ? "" : " ";
    }

    function frameWidth(spec, face) {
        if (!spec.fitFallback || face.name === spec.font || spec.lines.length < 2) return spec.width;
        // Find the interval where each line fits but the following word does not.
        var probe = doc.textFrames.pointText(point(spec.at));
        function measure(value) {
            probe.contents = value;
            var style = probe.textRange.characterAttributes;
            style.textFont = face;
            style.size = spec.size;
            style.tracking = 0;
            return probe.width;
        }
        try {
            var min = 0, max = spec.width;
            for (var i = 0; i < spec.lines.length; i++) {
                var line = spec.lines[i];
                min = Math.max(min, measure(line));
                if (i + 1 < spec.lines.length) {
                    max = Math.min(max, measure(line + separator(spec, line) + spec.lines[i + 1].split(" ")[0]));
                }
            }
            return min > 0 && min < max ? (min + max) / 2 : spec.width;
        } finally {
            probe.remove();
        }
    }

    function text(parent, spec) {
        var face = resolveFont(spec.font);
        var frame;
        if (spec.kind === "pointText") {
            // Some Illustrator versions reject assignments to frame.anchor.
            frame = doc.textFrames.pointText(point(spec.at));
            frame.contents = spec.text;
        } else {
            var bottom = spec.at[1] + spec.firstBaseline - spec.height;
            var box = rectangle(parent, [spec.at[0], bottom], frameWidth(spec, face), spec.height);
            box.filled = false;
            box.stroked = false;
            frame = doc.textFrames.areaText(box);
            var story = spec.lines[0];
            for (var j = 1; j < spec.lines.length; j++) {
                story += separator(spec, spec.lines[j - 1]) + spec.lines[j];
            }
            frame.contents = story;
        }
        if (parent.typename === "GroupItem") {
            frame.move(parent, ElementPlacement.PLACEATBEGINNING);
        }
        var range = frame.textRange;
        var character = range.characterAttributes;
        character.textFont = face;
        character.size = spec.size;
        character.fillColor = rgb(spec.fill);
        character.tracking = 0;
        var paragraph = range.paragraphAttributes;
        paragraph.justification = spec.align === "center" ? Justification.CENTER :
            spec.align === "right" ? Justification.RIGHT : Justification.LEFT;
        paragraph.hyphenation = false;
        paragraph.everyLineComposer = false;
        if (spec.kind === "areaText") {
            character.autoLeading = false;
            character.leading = spec.leading;
            if (typeof FirstBaselineType !== "undefined") {
                try {
                    frame.firstBaselineMin = spec.firstBaseline;
                    frame.firstBaseline = FirstBaselineType.BASELINEFIXED;
                } catch (unsupportedBaseline) {
                    // Older hosts use the default first baseline.
                }
            }
        }
        return frame;
    }

    function draw(parent, spec) {
        var item;
        if (spec.kind === "group" && spec.clip && spec.clip.subpaths && spec.clip.subpaths.length) {
            item = compoundClip(parent, spec);
        } else if (spec.kind === "group") {
            item = parent.groupItems.add();
            for (var i = 0; i < spec.items.length; i++) draw(item, spec.items[i]);
            if (spec.clip) clipGroup(item, spec.clip);
        } else if (spec.kind === "pointText" || spec.kind === "areaText") {
            item = text(parent, spec);
        } else if (spec.kind === "path" && spec.subpaths && spec.subpaths.length) {
            var result = compound(parent, spec);
            item = result.item;
            paint(result.first, spec);
        } else {
            item = spec.kind === "path" ? path(parent, spec) :
                rectangle(parent, spec.at, spec.width, spec.height);
            paint(item, spec);
        }
        if (spec.name) item.name = spec.name;
        return item;
    }

    var previous = app.coordinateSystem;
    try {
        app.coordinateSystem = CoordinateSystem.DOCUMENTCOORDINATESYSTEM;
        var first = artwork.artboards[0];
        doc = app.documents.add(DocumentColorSpace.RGB, first.width, first.height);
        var board = doc.artboards[0];
        board.name = first.name;
        var i;
        for (i = 1; i < artwork.artboards.length; i++) {
            var next = artwork.artboards[i];
            var left = board.artboardRect[2] + 36;
            var top = board.artboardRect[1];
            board = doc.artboards.add([left, top, left + next.width, top - next.height]);
            board.name = next.name;
        }
        for (i = 0; i < artwork.layers.length; i++) {
            var spec = artwork.layers[i];
            var layer = i === 0 ? doc.layers[0] : doc.layers.add();
            layer.name = spec.name;
            doc.activeLayer = layer;
            for (var j = 0; j < spec.items.length; j++) {
                var item = spec.items[j];
                origin = doc.artboards[item.artboard || 0].artboardRect;
                draw(layer, item);
            }
            layer.visible = spec.visible !== false;
            layer.locked = spec.locked === true;
        }
        doc.selection = null;
        app.redraw();
        if (substitutions.length) alert("Substituted fonts:\n" + substitutions.join("\n"));
    } catch (error) {
        var status = doc ? "The partial document is open." : "No document was created.";
        alert("Mondrian stopped. " + status + "\nLine " + error.line + ": " + error.message);
    } finally {
        app.coordinateSystem = previous;
    }
})`

// Include only artwork fields, in a stable order. Callers can keep unrelated
// application data alongside their artwork without publishing it in the JSX.
const artworkFields = [
	"artboards",
	"layers",
	"name",
	"width",
	"height",
	"visible",
	"locked",
	"items",
	"artboard",
	"kind",
	"at",
	"points",
	"incoming",
	"outgoing",
	"closed",
	"subpaths",
	"clip",
	"fillRule",
	"fill",
	"stroke",
	"color",
	"space",
	"components",
	"cap",
	"font",
	"size",
	"text",
	"lines",
	"flow",
	"align",
	"leading",
	"firstBaseline",
	"fitFallback",
]

/** Emit a standalone JSX program that builds a new unsaved Illustrator document. */
export function serializeIllustratorScript(
	document: ArtworkDocument,
	options: IllustratorScriptOptions = {},
): string {
	const fonts = options.fallbackFonts ?? []
	if (
		!Array.isArray(fonts) ||
		Array.from(fonts).some(
			(font) => typeof font !== "string" || !font.trim() || font.includes("\0"),
		)
	)
		throw new TypeError("Expected fallback PostScript font names")
	validateArtwork(document)
	function check(item: ArtworkItem) {
		if (item.kind === "image")
			throw new TypeError("Embedded images require PDF output")
		if (item.kind === "group") return item.items.forEach(check)
		const stroke = "stroke" in item ? item.stroke?.color : undefined
		if (
			item.fill?.space === "DeviceCMYK" ||
			item.fill?.space === "Separation" ||
			stroke?.space === "DeviceCMYK" ||
			stroke?.space === "Separation" ||
			("paintState" in item && item.paintState)
		)
			throw new TypeError("Print artwork requires editable PDF output")
		if (
			(item.kind === "pointText" || item.kind === "areaText") &&
			(item.runs ||
				item.transform ||
				item.renderingMode ||
				item.wordSpacing ||
				item.characterSpacing ||
				item.horizontalScale ||
				item.rise)
		)
			throw new TypeError("Advanced text styles require editable PDF output")
	}
	for (const layer of document.layers) layer.items.forEach(check)
	// A custom toJSON can change the values the interpreter will receive.
	const data = JSON.stringify(document, artworkFields, 2)
	validateArtwork(JSON.parse(data))
	const args = [data, JSON.stringify(Array.from(fonts))]
		.join(", ")
		.replace(/[^ -~\n]/gu, (character) =>
			character
				.split("")
				.map((unit) => "\\u" + unit.charCodeAt(0).toString(16).padStart(4, "0"))
				.join(""),
		)
	return `${script}(${args});\n`
}
