import type { AnchorsInnerShape, AnchorsOuterShape, ModulesShape, Shape } from "#lib/index.js";
import type { InheritableShape, PlaygroundQrCodeProps } from "./options.js";

import { ANCHORS_INNER_SHAPES, ANCHORS_OUTER_SHAPES, MODULES_SHAPES, SHAPES } from "#lib/index.js";

/** Shape props a tile renders its sample with. */
type ShapeTileProps = Partial<
	Pick<PlaygroundQrCodeProps, "anchorsInnerShape" | "anchorsOuterShape" | "modulesShape" | "shape">
>;

/** One choice of a shape picker. */
interface ShapeTile<T extends string> {
	label: string;
	qrCodeProps: ShapeTileProps;
	value: T;
}

const ANCHORS_INNER_SHAPE_TILES: readonly ShapeTile<InheritableShape<AnchorsInnerShape>>[] = ANCHORS_INNER_SHAPES.map(
	(anchorsInnerShape) => ({ label: anchorsInnerShape, qrCodeProps: { anchorsInnerShape }, value: anchorsInnerShape }),
);

const ANCHORS_OUTER_SHAPE_TILES: readonly ShapeTile<InheritableShape<AnchorsOuterShape>>[] = ANCHORS_OUTER_SHAPES.map(
	(anchorsOuterShape) => ({ label: anchorsOuterShape, qrCodeProps: { anchorsOuterShape }, value: anchorsOuterShape }),
);

const MODULES_SHAPE_TILES: readonly ShapeTile<InheritableShape<ModulesShape>>[] = MODULES_SHAPES.map(
	(modulesShape) => ({
		label: modulesShape,
		qrCodeProps: { modulesShape },
		value: modulesShape,
	}),
);

const SHAPE_TILES: readonly ShapeTile<Shape>[] = SHAPES.map((shape) => ({
	label: shape,
	qrCodeProps: { shape },
	value: shape,
}));

/**
 * Builds the "same as shape" tile of a layer picker: it previews the current `shape` shortcut.
 * @param shape - Current `shape` shortcut.
 * @returns The tile.
 */
function createInheritTile(shape: Shape): ShapeTile<"inherit"> {
	return { label: `same (${shape})`, qrCodeProps: { shape }, value: "inherit" };
}

export type { ShapeTile };

export { ANCHORS_INNER_SHAPE_TILES, ANCHORS_OUTER_SHAPE_TILES, createInheritTile, MODULES_SHAPE_TILES, SHAPE_TILES };
