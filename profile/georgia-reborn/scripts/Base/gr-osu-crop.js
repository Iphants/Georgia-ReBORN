'use strict';

/////////////////////////////////////////////////////////////////////////////////
// * Georgia-ReBORN: osu! style - Auto crop position of the cover background * //
/////////////////////////////////////////////////////////////////////////////////


/////////////////////////
// * OSU! COVER CROP * //
/////////////////////////
/**
 * Crop position of osu!-style cover backgrounds (window background and playlist album cards).
 * A global default plus optional per-album overrides, saved in georgia-reborn/cache/osu-crop.json.
 * Positions only move the crop up/down; covers wider than the target are always centered.
 *
 * How 'auto' finds the position (it only looks at the picture, there are no rules for specific songs or albums):
 * - focusStart() is the entry point. It caches the result and asks faces() for the anime faces in the cover.
 * - 2+ faces, or 1 clear face: findFaceCropStart() frames them.
 * - 1 small face that would pull the crop far up or down: findSingleFaceCropStart() checks the rest of the picture first.
 * - No face: findNoFaceCropStart() goes through a list of rules and falls back to 0.30.
 *
 * Units used throughout: positions and sizes of faces are fractions (0..1) of the cover. `winFrac` is the crop height
 * divided by the cover height. A crop start of 0 means the top edge and 1 the lowest possible position of the crop.
 */
const OsuCrop = {
	file: `${fb.ProfilePath}georgia-reborn\\cache\\osu-crop.json`,
	positions: { top: 0, upper: 0.3, center: 0.5, lower: 0.75, bottom: 1 },
	overrides: null,

	/** @returns {object} The per-album positions, read from the file on first use. */
	load() {
		if (this.overrides) return this.overrides;
		this.overrides = {};
		try {
			const text = Open(this.file, 65001);
			const data = text ? JSON.parse(text) : {};
			if (data && typeof data === 'object' && !Array.isArray(data)) this.overrides = data;
		} catch (e) {
			console.log('>>> osu crop: could not read osu-crop.json, starting empty');
		}
		return this.overrides;
	},

	/** @returns {string} The album's key (artist - album - date), or '' without a track. */
	keyFor(metadb) {
		return metadb ? `${$('%artist%', metadb)} - ${$('%album%', metadb)} - ${$('%date%', metadb) || 'Unknown'}` : '';
	},

	/** @returns {string} The album's own position, or '' when it uses the default. */
	get(metadb) {
		const key = this.keyFor(metadb);
		return key && this.load()[key] || '';
	},

	/**
	 * Saves the album's own position.
	 * @param {FbMetadbHandle} metadb - The album's track.
	 * @param {string} position - 'auto' or a name from `positions`; anything else removes the album's own position.
	 */
	set(metadb, position) {
		const key = this.keyFor(metadb);
		if (!key) return;
		const overrides = this.load();
		if (position && (position === 'auto' || this.positions[position] !== undefined)) overrides[key] = position;
		else delete overrides[key];
		Save(this.file, JSON.stringify(overrides, null, 2));
	},

	/** @returns {string} The position in effect for this album: its own, else the global one ('auto' by default). */
	position(metadb) {
		const position = this.get(metadb) || grSet.styleCoverBgOsuCrop || 'auto';
		return position === 'auto' || this.positions[position] !== undefined ? position : 'auto';
	},

	/**
	 * Gets the source y of a vertical crop of `cropH` pixels out of `image` for this album.
	 * 'auto' frames the faces and people/characters found in the cover (see faces, findCropStart), falling back to 'upper'.
	 * @param {FbMetadbHandle} metadb - The album's track.
	 * @param {GdiBitmap} image - The cover.
	 * @param {number} cropH - The crop height in source pixels.
	 * @returns {number} The source y.
	 */
	startY(metadb, image, cropH) {
		const room = Math.max(0, image.Height - cropH);
		const position = this.position(metadb);
		if (position === 'auto') {
			const frac = this.focusStart(metadb, image, cropH / image.Height);
			return room * (frac !== null ? frac : this.positions.upper);
		}
		return room * this.positions[position];
	},

	focusCache: new Map(),

	/** @type {{faces: number, scans: number, crop: number, crops: number, facesCached: number, cropCached: number}} Time spent (ms) since the last resetTiming(), for the debug performance overlay. */
	timing: { faces: 0, scans: 0, crop: 0, crops: 0, facesCached: 0, cropCached: 0 },

	/** Starts a new measurement, see `timing`. */
	resetTiming() {
		this.timing = { faces: 0, scans: 0, crop: 0, crops: 0, facesCached: 0, cropCached: 0 };
	},

	/** Writes the face detection and crop time since the last resetTiming() to the debug performance overlay. */
	showTiming() {
		const t = this.timing;
		const idle = (cached) => cached ? '0 ms (cache)' : 'not used';
		grm.debug.setOverlayTiming('osu -> faces', t.scans ? `${t.faces} ms (new)` : idle(t.facesCached || t.cropCached));
		grm.debug.setOverlayTiming('osu -> crop', t.crops ? `${t.crop} ms (new)` : idle(t.cropCached));
	},

	/** @returns {?number} Where the crop should start, 0 (top) .. 1 (bottom) of the free room (cached per album/crop size), or null. */
	focusStart(metadb, image, winFrac) {
		const key = `${this.keyFor(metadb)}|${image.Width}x${image.Height}|${winFrac.toFixed(3)}`;
		if (this.focusCache.has(key)) {
			this.timing.cropCached++;
			return this.focusCache.get(key);
		}
		const timeStart = Date.now();
		const facesBefore = this.timing.faces;
		let frac = null;
		try {
			const faces = this.faces(metadb, image);
			const allSmallLow = faces.length >= 2 &&
				faces.every(f => Math.max(f[2], f[3]) < 0.18 && f[1] >= 0.48) &&
				faces.some(f => f[1] >= 0.60);
			if (faces.length >= 2 && !allSmallLow) {
				frac = this.findFaceCropStart(faces, winFrac);
			} else {
				const singleFaceFrac = faces.length >= 1 ? this.findFaceCropStart(faces, winFrac) : null;
				const f0 = faces.length === 1 ? faces[0] : (allSmallLow ? faces.reduce((a, b) => (a[1] + a[3] > b[1] + b[3] ? a : b)) : null);
				const f0Size = f0 ? Math.max(f0[2], f0[3]) : 0;
				const f0OffCenter = f0 ? Math.abs(f0[0] + f0[2] / 2 - 0.5) : 0;
				const needsLowerCheck = f0 && f0Size < 0.34 && singleFaceFrac * (1 - winFrac) > 0.14 && (f0[1] >= 0.38 || f0OffCenter >= 0.16);
				const needsCornerCheck = faces.length === 1 && f0 && f0Size < 0.30 && f0OffCenter > 0.25 && singleFaceFrac < 0.22;
				if (faces.length >= 1 && !needsLowerCheck && !needsCornerCheck) {
					frac = singleFaceFrac;
				} else {
					const N = 96;
					const sw = image.Width >= image.Height ? N : Math.max(1, Math.round(N * image.Width / image.Height));
					const sh = image.Width >= image.Height ? Math.max(1, Math.round(N * image.Height / image.Width)) : N;
					const small = image.Resize(sw, sh, InterpolationMode.HighQualityBilinear);
					const data = small && small.GetPixelData('rgba32');
					if (small && typeof small.Dispose === 'function') small.Dispose();
					if (data && data.length >= sw * sh * 4) {
						frac = f0
							? this.findSingleFaceCropStart(data, sw, sh, 4, Math.floor(data.length / sh), winFrac, f0, singleFaceFrac)
							: this.findCropStart(data, sw, sh, 4, Math.floor(data.length / sh), winFrac, faces);
					} else if (singleFaceFrac !== null) {
						frac = singleFaceFrac;
					}
				}
			}
		} catch (e) {
			console.log('>>> osu crop: subject detection failed', e);
		}
		this.timing.crop += Math.max(0, Date.now() - timeStart - (this.timing.faces - facesBefore)); // * Without the face scan
		this.timing.crops++;
		this.focusCache.set(key, frac);
		while (this.focusCache.size > 300) this.focusCache.delete(this.focusCache.keys().next().value);
		return frac;
	},

	/**
	 * Resolves vertical framing when only one medium/small anime face was detected and centering it would
	 * crop off >14% of the top of the cover. Checks the actual pixels above that face to distinguish:
	 * - Multi-character group covers where upper characters were missed by the frontal face cascade
	 *   (dense foreground artwork or solid character shapes surviving 5x5 opening above the face) ->
	 *   keeps the crop in the upper zone while still fitting the detected face whenever geometry allows.
	 * - Solo characters below open sky, smooth clouds, or a floating thin title logo -> keeps `faceFrac`.
	 * @param {Uint8Array} data - RGBA pixel data.
	 * @param {number} sw - Width.
	 * @param {number} sh - Height.
	 * @param {number} bpp - Bytes per pixel (RGBA = 4).
	 * @param {number} stride - Bytes per row.
	 * @param {number} winFrac - Crop height / image height.
	 * @param {number[]} face - The lone detected face [x, y, w, h] in fractions.
	 * @param {number} faceFrac - Raw `findFaceCropStart` result for this face.
	 * @returns {number} The crop start 0 (top) .. 1 (bottom) of the free room.
	 */
	findSingleFaceCropStart(data, sw, sh, bpp, stride, winFrac, face, faceFrac) {
		const area = sw * sh;
		const R = new Uint8Array(area), G = new Uint8Array(area), B = new Uint8Array(area);
		for (let y = 0; y < sh; y++) {
			for (let x = 0; x < sw; x++) {
				const o = y * stride + x * bpp, i = y * sw + x;
				R[i] = data[o]; G[i] = data[o + 1]; B[i] = data[o + 2];
			}
		}

		const room = Math.max(1e-6, 1 - winFrac);
		const faceTop = faceFrac * room;
		const [fx, fy, fw, fh] = face;
		const fSize = Math.max(fw, fh);

		// * Check 1: a lone small/medium face in the far top-left or top-right corner (e.g., a corner sticker)
		// * pulls the crop to the very top edge, shoving the real central subject down into the lower bar. When the middle-center band [x=22..78%, y=30..72%] holds dense artwork, ease down
		// * slightly so the central character sits dead center while keeping the corner face's eyes in frame.
		if (fSize < 0.30 && Math.abs(fx + fw / 2 - 0.5) > 0.25 && faceFrac < 0.22) {
			if (this._hasCenterSubject(R, G, B, sw, sh)) {
				// * Only tiny corner stickers (<16%) may ease slightly into the face box; medium/large
				// * corner characters keep their full top edge intact so eyes/foreheads are never sliced.
				const clip = fSize < 0.16 ? fh * 0.25 : 0;
				const targetTop = Math.min(room * 0.36, Math.max(faceTop, fy + clip));
				return Math.max(0, Math.min(1, targetTop / room));
			}
			return faceFrac;
		}

		// * Check 2: lone lower/medium face pulling the crop down past the top 14% — check if upper characters were missed
		if (!this._hasUpperSubject(R, G, B, sw, sh, face)) return faceFrac;

		// * A lone face sitting at the very bottom edge (fy >= 0.68, e.g., a clock or emblem mistaken
		// * for a face) when real artwork occupies the upper region is not the main portrait head:
		// * hand off cleanly to the no-face cropper instead of yanking the frame to the bottom edge.
		if (fy >= 0.68) {
			return this.findNoFaceCropStart(R, G, B, sw, sh, winFrac);
		}

		// * Reserve the bottom ~20% for the taller lower bar (controls + lifted Pills waveform) so lifting the
		// * crop to save missed upper characters never pushes a main portrait face down into the lower bar.
		// * Exception: when only a tiny face (<16%) sits way down in the bottom third (fy >= 0.60, e.g., the upright
		// * bottom character of a 360-degree circular wreath), reserving 21% below it cuts off the upper half of
		// * the composition; keep its eyes inside the frame (92%) so the whole ring centers cleanly.
		const smallBottomThird = fSize < 0.16 && fy >= 0.60;
		const lowerBarFrac = (typeof grm !== 'undefined' && grm.ui && grm.ui.wh > 0 && grm.ui.lowerBarHeight > 0)
			? Math.max(0.20, Math.min(0.24, grm.ui.lowerBarHeight / grm.ui.wh + 0.04))
			: 0.21;
		const safeBotFrac = smallBottomThird ? 0.92 : (1 - lowerBarFrac);
		const faceAnchor = smallBottomThird ? (fy + fh * 0.50) : (fy + fh * 0.65);
		const minTopClearBar = Math.max(0, faceAnchor - safeBotFrac * winFrac);
		const targetTop = Math.min(faceTop, Math.max(room * 0.14, minTopClearBar));
		return Math.max(0, Math.min(1, targetTop / room));
	},

	/**
	 * Checks whether the middle-center band [x=22..78%, y=30..72%] holds a dense illustrated centerpiece
	 * (used when a lone small/medium face in the far top corner would otherwise yank the crop to y=0).
	 * @param {Uint8Array} R - Red channel.
	 * @param {Uint8Array} G - Green channel.
	 * @param {Uint8Array} B - Blue channel.
	 * @param {number} sw - Width.
	 * @param {number} sh - Height.
	 * @returns {boolean} True when a dense central subject occupies the middle band.
	 */
	_hasCenterSubject(R, G, B, sw, sh) {
		const area = sw * sh;
		const L = new Float32Array(area);
		for (let i = 0; i < area; i++) L[i] = (0.299 * R[i] + 0.587 * G[i] + 0.114 * B[i]) / 255;
		const inv255 = 1 / 255;
		const y0 = Math.max(2, Math.round(sh * 0.30));
		const y1 = Math.min(sh - 2, Math.round(sh * 0.72));
		const x0 = Math.max(2, Math.round(sw * 0.22));
		const x1 = Math.min(sw - 2, Math.round(sw * 0.78));
		let detSum = 0, softCnt = 0, cnt = 0;
		for (let y = y0; y < y1; y++) {
			for (let x = x0; x < x1; x++) {
				const i = y * sw + x;
				const ldx = L[i + 1] - L[i - 1], ldy = L[i + sw] - L[i - sw];
				const lgrad = Math.sqrt(ldx * ldx + ldy * ldy);
				const rdx = (R[i + 1] - R[i - 1]) * inv255, rdy = (R[i + sw] - R[i - sw]) * inv255;
				const gdx = (G[i + 1] - G[i - 1]) * inv255, gdy = (G[i + sw] - G[i - sw]) * inv255;
				const bdx = (B[i + 1] - B[i - 1]) * inv255, bdy = (B[i + sw] - B[i - sw]) * inv255;
				const cgrad = Math.sqrt((rdx * rdx + rdy * rdy + gdx * gdx + gdy * gdy + bdx * bdx + bdy * bdy) / 3);
				const rg = 0.7 * lgrad + 0.3 * cgrad;
				if (rg >= 0.05) softCnt++;
				const g = rg - 0.12;
				if (g > 0) detSum += g * Math.sqrt(g);
				cnt++;
			}
		}
		if (!cnt) return false;
		return (softCnt / cnt) >= 0.35 && (detSum / cnt) >= 0.015;
	},

	/**
	 * Checks whether the region above a lone lower/medium detected face contains genuine foreground
	 * subjects (missed upper anime characters) rather than open sky, smooth clouds, or thin floating text.
	 * @param {Uint8Array} R - Red channel.
	 * @param {Uint8Array} G - Green channel.
	 * @param {Uint8Array} B - Blue channel.
	 * @param {number} sw - Width.
	 * @param {number} sh - Height.
	 * @param {number[]} face - Detected face [x, y, w, h] in fractions.
	 * @returns {boolean} True when solid/detailed foreground subjects occupy the upper region.
	 */
	_hasUpperSubject(R, G, B, sw, sh, face) {
		const area = sw * sh;
		const L = new Float32Array(area);
		for (let i = 0; i < area; i++) L[i] = (0.299 * R[i] + 0.587 * G[i] + 0.114 * B[i]) / 255;

		const detail = new Float32Array(area);
		const rawG = new Float32Array(area);
		const inv255 = 1 / 255;
		const borderPad = Math.min(2, Math.floor(Math.min(sw, sh) / 8));
		const pad = Math.max(1, borderPad);
		let imgDetSum = 0;
		for (let y = pad; y < sh - pad; y++) {
			for (let x = pad; x < sw - pad; x++) {
				const i = y * sw + x;
				const ldx = L[i + 1] - L[i - 1], ldy = L[i + sw] - L[i - sw];
				const lgrad = Math.sqrt(ldx * ldx + ldy * ldy);
				const rdx = (R[i + 1] - R[i - 1]) * inv255, rdy = (R[i + sw] - R[i - sw]) * inv255;
				const gdx = (G[i + 1] - G[i - 1]) * inv255, gdy = (G[i + sw] - G[i - sw]) * inv255;
				const bdx = (B[i + 1] - B[i - 1]) * inv255, bdy = (B[i + sw] - B[i - sw]) * inv255;
				const cgrad = Math.sqrt((rdx * rdx + rdy * rdy + gdx * gdx + gdy * gdy + bdx * bdx + bdy * bdy) / 3);
				const rg = 0.7 * lgrad + 0.3 * cgrad;
				rawG[i] = rg;
				const g = rg - 0.12;
				if (g > 0) {
					const d = g * Math.sqrt(g);
					detail[i] = d;
					imgDetSum += d;
				}
			}
		}

		const [, fy, , fh] = face;
		const y0 = Math.max(pad, Math.round(sh * 0.04));
		const y1 = Math.min(Math.round(sh * 0.46), Math.max(Math.round(sh * 0.24), Math.round(sh * (fy - 0.01))));
		if (y1 - y0 < 6) return false;

		let uSum = 0, uCount = 0, activeCols = 0, softUpperCnt = 0;
		const totalCols = Math.max(1, sw - 2 * pad);
		for (let x = pad; x < sw - pad; x++) {
			let colSum = 0;
			for (let y = y0; y < y1; y++) {
				const i = y * sw + x;
				const d = detail[i];
				uSum += d;
				colSum += d;
				if (rawG[i] >= 0.05) softUpperCnt++;
				uCount++;
			}
			if (colSum / (y1 - y0) >= 0.014) activeCols++;
		}
		const upperDet = uSum / Math.max(1, uCount);
		const activeColFrac = activeCols / totalCols;
		const softUpper = softUpperCnt / Math.max(1, uCount);

		const fy0 = Math.max(pad, Math.round(sh * fy));
		const fy1 = Math.min(sh - pad, Math.max(fy0 + 1, Math.round(sh * (fy + fh))));
		let fSum = 0, fCount = 0;
		for (let y = fy0; y < fy1; y++) {
			for (let x = pad; x < sw - pad; x++) {
				fSum += detail[y * sw + x];
				fCount++;
			}
		}
		const faceBandDet = fSum / Math.max(1, fCount);
		const imgDet = imgDetSum / Math.max(1, (sw - 2 * pad) * (sh - 2 * pad));
		const refDet = Math.max(faceBandDet, imgDet, 0.02);

		// * Dominant border color & top-edge uniformity (distinguishes full-bleed covers from clean sky/margin)
		const bHist = new Map();
		const qk = (i) => ((R[i] / 24) | 0) * 4096 + ((G[i] / 24) | 0) * 64 + ((B[i] / 24) | 0);
		const bIdx = [];
		const m = borderPad;
		const band = Math.min(3, Math.max(1, Math.floor(Math.min(sw, sh) / 24)));
		const sideEnd = Math.floor(sh * 0.65);
		for (let y = m; y < Math.min(sh - m, m + band); y++) {
			for (let x = m; x < sw - m; x++) bIdx.push(y * sw + x);
		}
		const topCount = bIdx.length;
		for (let y = m + band; y < Math.min(sh - m, sideEnd); y++) {
			for (let x = m; x < Math.min(sw - m, m + band); x++) bIdx.push(y * sw + x);
			for (let x = Math.max(m + band, sw - m - band); x < sw - m; x++) bIdx.push(y * sw + x);
		}
		for (let k = 0; k < bIdx.length; k++) {
			const key = qk(bIdx[k]);
			bHist.set(key, (bHist.get(key) || 0) + 1);
		}
		let bgKey = -1, bgCount = -1;
		for (const [k, c] of bHist) if (c > bgCount) { bgCount = c; bgKey = k; }
		let br = 0, bg = 0, bb = 0, bn = 0;
		for (let k = 0; k < bIdx.length; k++) {
			const i = bIdx[k];
			if (qk(i) === bgKey) { br += R[i]; bg += G[i]; bb += B[i]; bn++; }
		}
		if (bn > 0) { br /= bn; bg /= bn; bb /= bn; }

		let topMatched = 0;
		for (let k = 0; k < topCount; k++) {
			const i = bIdx[k];
			const dr = R[i] - br, dg = G[i] - bg, db = B[i] - bb;
			if (dr * dr + dg * dg + db * db <= 55 * 55) topMatched++;
		}
		const topBorderMatch = topCount > 0 ? topMatched / topCount : 0;

		// * Signal A: Full-bleed illustrated characters reaching the top edge & spanning across the upper region
		// * (includes a pastel/watercolor path using soft gradient density so soft-contrast covers are not missed)
		if (topBorderMatch < 0.65) {
			const fullBleedDetail = upperDet >= 0.018 && upperDet >= 0.35 * refDet && activeColFrac >= 0.42;
			const fullBleedPastel = (softUpper >= 0.38 && upperDet >= 0.006 && upperDet >= 0.40 * Math.max(faceBandDet, imgDet, 0.008)) ||
				(softUpper >= 0.55 && upperDet >= 0.006 && upperDet >= 0.35 * Math.max(imgDet, 0.008));
			return fullBleedDetail || fullBleedPastel;
		}

		// * Signal B: Clean upper sky/backdrop — run 5x5 opening (erases thin floating title logos)
		// * and check for substantial, detailed solid shapes (missed upper character heads/bodies, not flat clouds)
		const fg = new Uint8Array(area);
		for (let y = m; y < sh; y++) {
			for (let x = m; x < sw - m; x++) {
				const i = y * sw + x;
				const dr = R[i] - br, dg = G[i] - bg, db = B[i] - bb;
				if (dr * dr + dg * dg + db * db > 55 * 55) fg[i] = 1;
			}
		}
		const morph1D = (src, horiz, erode) => {
			const out = new Uint8Array(area);
			for (let y = 0; y < sh; y++) {
				for (let x = 0; x < sw; x++) {
					let v = erode ? 1 : 0;
					if (horiz) {
						const x0 = Math.max(0, x - 2), x1 = Math.min(sw - 1, x + 2);
						for (let xx = x0; xx <= x1; xx++) {
							const s = src[y * sw + xx];
							if (erode) { if (!s) { v = 0; break; } }
							else { if (s) { v = 1; break; } }
						}
					} else {
						const y0 = Math.max(0, y - 2), y1 = Math.min(sh - 1, y + 2);
						for (let yy = y0; yy <= y1; yy++) {
							const s = src[yy * sw + x];
							if (erode) { if (!s) { v = 0; break; } }
							else { if (s) { v = 1; break; } }
						}
					}
					out[y * sw + x] = v;
				}
			}
			return out;
		};
		const solid = morph1D(morph1D(morph1D(morph1D(fg, true, true), false, true), true, false), false, false);
		let solidCnt = 0, solidDetSum = 0, solidSoftCnt = 0;
		for (let y = y0; y < y1; y++) {
			for (let x = pad; x < sw - pad; x++) {
				const i = y * sw + x;
				if (solid[i]) {
					solidCnt++;
					solidDetSum += detail[i];
					if (rawG[i] >= 0.05) solidSoftCnt++;
				}
			}
		}
		const solidFrac = solidCnt / Math.max(1, uCount);
		const solidDet = solidDetSum / Math.max(1, solidCnt);
		const solidSoft = solidSoftCnt / Math.max(1, solidCnt);
		const solidDetailed = solidFrac >= 0.18 && solidDet >= 0.020 && upperDet >= 0.35 * refDet && activeColFrac >= 0.30;
		const solidPastel = solidFrac >= 0.35 && solidSoft >= 0.45 && solidDet >= 0.008 && upperDet >= 0.22 * refDet;
		return solidDetailed || solidPastel;
	},

	facesFile: `${fb.ProfilePath}georgia-reborn\\cache\\osu-faces-v3.json`,
	facesStore: null,
	facesSaveTimer: null,

	/**
	 * Finds the anime faces of a cover (lbpcascade_animeface, see gr-animeface.js), cached per album in memory
	 * and in georgia-reborn/cache/osu-faces-v3.json, so each cover is only scanned once.
	 * Pass 1 looks at the cover at 264 px, pass 2 looks for small faces (crowds, full-body figures far away)
	 * at 528 px. Takes about 100-200 ms per cover, once.
	 * @param {FbMetadbHandle} metadb - The album's track.
	 * @param {GdiBitmap} image - The cover.
	 * @returns {Array<number[]>} Faces as [x, y, w, h] fractions of the cover size.
	 */
	faces(metadb, image) {
		if (!this.facesStore) {
			this.facesStore = {};
			try {
				const text = Open(this.facesFile, 65001);
				const data = text ? JSON.parse(text) : {};
				if (data && typeof data === 'object' && !Array.isArray(data)) this.facesStore = data;
			} catch (e) {}
		}
		const key = `${this.keyFor(metadb)}|${image.Width}x${image.Height}`;
		if (this.facesStore[key]) {
			this.timing.facesCached++;
			return this.facesStore[key];
		}
		const timeStart = Date.now();
		if (!AnimeFaceDetector.load()) return [];

		const scan = (longSide, opt) => {
			const scale = longSide / Math.max(image.Width, image.Height);
			const w = Math.max(24, Math.round(image.Width * scale)), h = Math.max(24, Math.round(image.Height * scale));
			const img = image.Resize(w, h, InterpolationMode.HighQualityBicubic);
			const data = img && img.GetPixelData('rgba32');
			if (img && typeof img.Dispose === 'function') img.Dispose();
			if (!data || data.length < w * h * 4) return [];
			const gray = AnimeFaceDetector.toGray(data, w, h, 4, Math.floor(data.length / h), false);
			const stride = Math.floor(data.length / h);
			// * Real faces have light, not very saturated skin on the cheeks (any tint); false hits on logos and
			// * ornaments don't. Checked on 145 detected faces: all real ones >= 15%, a logo 1%.
			const skinLike = (f) => {
				let n = 0, ok = 0;
				for (let y = Math.floor(f.y + f.h * 0.35); y < Math.floor(f.y + f.h * 0.85); y++) {
					for (let x = Math.floor(f.x + f.w * 0.2); x < Math.floor(f.x + f.w * 0.8); x++) {
						const o = y * stride + x * 4;
						const mx = Math.max(data[o], data[o + 1], data[o + 2]), mn = Math.min(data[o], data[o + 1], data[o + 2]);
						n++;
						if (mx >= 110 && mx - mn < 0.45 * mx) ok++;
					}
				}
				return n ? ok / n : 0;
			};
			return AnimeFaceDetector.detect(gray, w, h, opt).filter(f => skinLike(f) >= 0.12).map(f => [f.x / w, f.y / h, f.w / w, f.h / h]);
		};
		let faces = [];
		try {
			faces = scan(264, {});
			const inside = (f, g) => f[0] + f[2] / 2 > g[0] && f[0] + f[2] / 2 < g[0] + g[2] && f[1] + f[3] / 2 > g[1] && f[1] + f[3] / 2 < g[1] + g[3];
			for (const small of scan(528, { maxFactor: 2, minNeighbors: 4 })) { // * Stricter: small false hits (logos, ornaments) are common
				if (!faces.some(f => inside(small, f) || inside(f, small))) faces.push(small);
			}
		} catch (e) {
			console.log('>>> osu crop: face detection failed', e);
		}
		this.timing.faces += Date.now() - timeStart;
		this.timing.scans++;
		this.facesStore[key] = faces.map(f => f.map(v => Math.round(v * 1e4) / 1e4));
		clearTimeout(this.facesSaveTimer);
		this.facesSaveTimer = setTimeout(() => Save(this.facesFile, JSON.stringify(this.facesStore)), 2000);
		return this.facesStore[key];
	},

	/**
	 * Pure hierarchical face-based vertical framing used whenever reliable anime faces are detected.
	 * Deliberately avoids crude foreground/skin pixel heuristics so colorful title logos or graffiti
	 * at the top or bottom of a cover can never pull the crop away from real character faces.
	 *
	 * Three strictly ordered tiers:
	 * 1) Coverage (dominant, weight 4.0): keep faces inside the crop (smooth ramp near 1.0 + top-edge decapitation penalty).
	 * 2) Positioning (tiebreaker, weight 0.55): when coverage ties, center faces at the upper-middle sweet spot (~35% down),
	 *    clear of both the top menu bar and the lower seekbar/controls.
	 * 3) Headroom (weight 0.25): preserve ~35% face-height above each visible face for hair, crowns, and bows.
	 * @param {Array<number[]>} faces - Detected faces as [x, y, w, h] fractions.
	 * @param {number} winFrac - Crop height / image height.
	 * @returns {number} The crop start 0 (top) .. 1 (bottom) of the free room.
	 */
	findFaceCropStart(faces, winFrac) {
		const sh = 96;
		const win = Math.max(1, Math.round(sh * winFrac));
		if (sh <= win) return 0.5;

		// * Bimodal split-collage detection: when detected faces split cleanly into an upper row and a lower row
		// * separated by a wide central gap (>= 20% height, e.g., a central title logo or banner) and span taller
		// * than the crop window, winner-take-all coverage would slam the crop to 0.00 or 1.00 and chop off the
		// * center logo + opposite row. Center the crop on the compositional midpoint instead.
		if (faces.length >= 2 && winFrac >= 0.40) {
			const intervals = faces.map(f => [f[1], f[1] + f[3]]).sort((a, b) => a[0] - b[0]);
			const merged = [intervals[0].slice()];
			for (let i = 1; i < intervals.length; i++) {
				const last = merged[merged.length - 1];
				if (intervals[i][0] <= last[1]) last[1] = Math.max(last[1], intervals[i][1]);
				else merged.push(intervals[i].slice());
			}
			const span = merged[merged.length - 1][1] - merged[0][0];
			if (merged.length >= 2 && span > winFrac + 0.10) {
				let bestGap = 0, gapTop = 0, gapBot = 0;
				for (let i = 1; i < merged.length; i++) {
					const g = merged[i][0] - merged[i - 1][1];
					if (g > bestGap) { bestGap = g; gapTop = merged[i - 1][1]; gapBot = merged[i][0]; }
				}
				const gapCenter = (gapTop + gapBot) * 0.5;
				if (bestGap >= 0.20 && gapCenter >= 0.38 && gapCenter <= 0.62) {
					const center = 0.45 * gapCenter + 0.55 * 0.50;
					const targetTop = center - 0.47 * winFrac;
					return Math.max(0, Math.min(1, targetTop / (1 - winFrac)));
				}
			}
		}

		// * Face weight: size, slightly favoring faces closer to the horizontal middle
		const faceW = faces.map(([fx, , fw, fh]) => Math.sqrt(fw * fh) * (0.7 + 0.3 * (1 - Math.abs(fx + fw / 2 - 0.5) * 2)));
		const faceTotal = faceW.reduce((a, b) => a + b, 0);
		if (!faceTotal) return 0.3;

		let best = 0, bestScore = -Infinity;
		for (let s = 0; s <= sh - win; s++) {
			const top = s / sh, bot = (s + win) / sh, wsz = win / sh;
			let cov = 0, pos = 0, headRoom = 0;
			for (let i = 0; i < faces.length; i++) {
				const [, fy, , fh] = faces[i];
				const vis = Math.max(0, Math.min(fy + fh, bot) - Math.max(fy, top)) / fh;
				const visScore = vis >= 0.999 ? 1.0 : vis >= 0.82 ? 0.65 + 0.35 * ((vis - 0.82) / 0.18) : vis * 0.35;
				cov += faceW[i] * visScore;
				if (fy < top && vis < 0.95) cov -= faceW[i] * 0.20 * (1 - vis);

				if (vis >= 0.85) {
					const hairTop = Math.max(0, fy - fh * 0.35);
					const hairVis = hairTop < fy ? Math.max(0, Math.min(fy, bot) - Math.max(hairTop, top)) / (fy - hairTop) : 1;
					headRoom += faceW[i] * hairVis;
				}
				if (vis >= 0.80) {
					const cpos = (fy + fh / 2 - top) / wsz;
					pos += faceW[i] * Math.max(0, 1 - Math.abs(cpos - 0.35) / 0.55);
				}
			}
			const score = (4.0 * cov + 0.55 * pos + 0.25 * headRoom) / faceTotal -
				0.04 * Math.abs(s / (sh - win) - 0.30);
			if (score > bestScore) { bestScore = score; best = s; }
		}
		return best / (sh - win);
	},

	/**
	 * Finds the best vertical crop for the people/characters of a cover. Detected anime faces lead:
	 * - When reliable faces are detected, `findFaceCropStart` frames them directly by coverage, upper-middle
	 *   positioning, and hair headroom (immune to colorful top/bottom logos).
	 * - A single small/medium face low in the cover or off to the side goes to `findSingleFaceCropStart`.
	 * - Without a detected face (side views, tilted close-ups, distant figures), `findNoFaceCropStart` tries its
	 *   rules and keeps balanced/busy close-ups untouched at 0.30 ('upper').
	 * @param {Uint8Array} data - Pixel data.
	 * @param {number} sw - Width.
	 * @param {number} sh - Height.
	 * @param {number} bpp - Bytes per pixel (RGBA = 4).
	 * @param {number} stride - Bytes per row.
	 * @param {number} winFrac - Crop height / image height.
	 * @param {Array<number[]>} [faces] - Detected faces as [x, y, w, h] fractions.
	 * @returns {number} The crop start 0 (top) .. 1 (bottom) of the free room.
	 */
	findCropStart(data, sw, sh, bpp, stride, winFrac, faces = []) {
		const allSmallLow = faces.length >= 2 &&
			faces.every(f => Math.max(f[2], f[3]) < 0.18 && f[1] >= 0.48) &&
			faces.some(f => f[1] >= 0.60);
		if (faces.length >= 2 && !allSmallLow) return this.findFaceCropStart(faces, winFrac);
		if (faces.length >= 1) {
			const faceFrac = this.findFaceCropStart(faces, winFrac);
			const f0 = faces.length === 1 ? faces[0] : faces.reduce((a, b) => (a[1] + a[3] > b[1] + b[3] ? a : b));
			const f0Size = Math.max(f0[2], f0[3]);
			const f0OffCenter = Math.abs(f0[0] + f0[2] / 2 - 0.5);
			const needsLowerCheck = f0Size < 0.34 && faceFrac * (1 - winFrac) > 0.14 && (f0[1] >= 0.38 || f0OffCenter >= 0.16);
			const needsCornerCheck = faces.length === 1 && f0Size < 0.30 && f0OffCenter > 0.25 && faceFrac < 0.22;
			if (!needsLowerCheck && !needsCornerCheck) return faceFrac;
			return this.findSingleFaceCropStart(data, sw, sh, bpp, stride, winFrac, f0, faceFrac);
		}

		const area = sw * sh;
		const R = new Uint8Array(area), G = new Uint8Array(area), B = new Uint8Array(area);
		for (let y = 0; y < sh; y++) {
			for (let x = 0; x < sw; x++) {
				const o = y * stride + x * bpp, i = y * sw + x;
				R[i] = data[o]; G[i] = data[o + 1]; B[i] = data[o + 2];
			}
		}
		return this.findNoFaceCropStart(R, G, B, sw, sh, winFrac);
	},

	/**
	 * Conservative fallback vertical crop for covers where no anime face was detected.
	 * Defaults to 0.30 ('upper') so balanced/busy close-ups stay untouched, and only shifts away when one of these
	 * rules matches. They are tried in this order and the first match wins, so the order matters:
	 * - Rule 1: A single dominant solid figure is anchored below a top margin / floating title logo (background
	 *   sampled from the top/side borders so large characters are not mistaken for background; 5x5 opening detaches
	 *   thin strokes and floating title logos; flat bright cloud/sky blobs are filtered out by luminance + detail).
	 * - Rule 2: Strong visual detail is heavily concentrated outside the default 0.30 window (e.g., wide sky/clouds
	 *   with distant figures in the lower third), gated by both gain and ratio so full-bleed covers stay at 0.30.
	 * - Rule 3: Centered graphic, title text or emblem with quiet areas above and below it.
	 * - Rule 4: Centered emblem/logo floating over a patterned backdrop.
	 * - Rule 5: Figure high up in an open sky whose top the default crop would cut off.
	 * - Rule 6: Close-up portrait the face detector missed: hair at the top, skin in the lower half.
	 * - Rule 7: Portrait with a narrow, busy eye line a bit below the middle and skin under it.
	 *
	 * The thresholds were tuned by eye on a collection of real covers. Changing one can shift covers of another rule.
	 *
	 * Short names used below (sizes in pixels of the small copy of the cover):
	 * - `win` crop height, `room` free room (`sh - win`), `sDef` the default 0.30 start, `pad` / `m` ignored outer border.
	 * - `L` luminance 0..1, `rawG` local contrast, `detail` strong contrast only, `thr` contrast floor of this cover.
	 * - `br`, `bg`, `bb` background color, `wx` column weight (the middle counts most).
	 * - `rowE` detail per row, `pref[y]` detail of all rows above y, `totE` detail of the whole cover.
	 * - `p15`, `p50`, `p85` heights above which 15 %, 50 % and 85 % of the detail lies.
	 * @param {Uint8Array} R - Red channel.
	 * @param {Uint8Array} G - Green channel.
	 * @param {Uint8Array} B - Blue channel.
	 * @param {number} sw - Width.
	 * @param {number} sh - Height.
	 * @param {number} winFrac - Crop height / image height.
	 * @returns {number} The crop start 0 (top) .. 1 (bottom) of the free room.
	 */
	findNoFaceCropStart(R, G, B, sw, sh, winFrac) {
		const area = sw * sh;
		const win = Math.max(1, Math.round(sh * winFrac));
		if (sh <= win) return 0.5;
		const room = sh - win;
		const sDef = Math.round(room * 0.3);

		// * 1. Luminance and strong local detail (suppresses smooth sky/cloud gradients via soft threshold)
		const L = new Float32Array(area);
		for (let i = 0; i < area; i++) L[i] = (0.299 * R[i] + 0.587 * G[i] + 0.114 * B[i]) / 255;

		const rawG = new Float32Array(area);
		const detail = new Float32Array(area);
		const inv255 = 1 / 255;
		const borderPad = Math.min(2, Math.floor(Math.min(sw, sh) / 8));
		const pad = Math.max(1, borderPad);
		for (let y = pad; y < sh - pad; y++) {
			for (let x = pad; x < sw - pad; x++) {
				const i = y * sw + x;
				const ldx = L[i + 1] - L[i - 1], ldy = L[i + sw] - L[i - sw];
				const lgrad = Math.sqrt(ldx * ldx + ldy * ldy);
				const rdx = (R[i + 1] - R[i - 1]) * inv255, rdy = (R[i + sw] - R[i - sw]) * inv255;
				const gdx = (G[i + 1] - G[i - 1]) * inv255, gdy = (G[i + sw] - G[i - sw]) * inv255;
				const bdx = (B[i + 1] - B[i - 1]) * inv255, bdy = (B[i + sw] - B[i - sw]) * inv255;
				const cgrad = Math.sqrt((rdx * rdx + rdy * rdy + gdx * gdx + gdy * gdy + bdx * bdx + bdy * bdy) / 3);
				const rg = 0.7 * lgrad + 0.3 * cgrad;
				rawG[i] = rg;
				const g = rg - 0.12;
				if (g > 0) detail[i] = g * Math.sqrt(g);
			}
		}

		// * 2. Border-based background colour (top + upper left/right margins, inset to ignore 1px cover frames)
		const bHist = new Map();
		const qk = (i) => ((R[i] / 24) | 0) * 4096 + ((G[i] / 24) | 0) * 64 + ((B[i] / 24) | 0);
		const bIdx = [];
		const m = borderPad;
		const band = Math.min(3, Math.max(1, Math.floor(Math.min(sw, sh) / 24)));
		const sideEnd = Math.floor(sh * 0.65);
		for (let y = m; y < Math.min(sh - m, m + band); y++) {
			for (let x = m; x < sw - m; x++) bIdx.push(y * sw + x);
		}
		const topCount = bIdx.length;
		for (let y = m + band; y < Math.min(sh - m, sideEnd); y++) {
			for (let x = m; x < Math.min(sw - m, m + band); x++) bIdx.push(y * sw + x);
			for (let x = Math.max(m + band, sw - m - band); x < sw - m; x++) bIdx.push(y * sw + x);
		}
		for (let k = 0; k < bIdx.length; k++) {
			const key = qk(bIdx[k]);
			bHist.set(key, (bHist.get(key) || 0) + 1);
		}
		let bgKey = -1, bgCount = -1;
		for (const [k, c] of bHist) if (c > bgCount) { bgCount = c; bgKey = k; }
		let br = 0, bg = 0, bb = 0, bn = 0;
		for (let k = 0; k < bIdx.length; k++) {
			const i = bIdx[k];
			if (qk(i) === bgKey) { br += R[i]; bg += G[i]; bb += B[i]; bn++; }
		}
		if (bn > 0) { br /= bn; bg /= bn; bb /= bn; }

		let borderMatch = 0;
		let topBorderMatch = 0;
		if (bIdx.length > 0) {
			let matched = 0;
			let topMatched = 0;
			for (let k = 0; k < bIdx.length; k++) {
				const i = bIdx[k];
				const dr = R[i] - br, dg = G[i] - bg, db = B[i] - bb;
				if (dr * dr + dg * dg + db * db <= 55 * 55) {
					matched++;
					if (k < topCount) topMatched++;
				}
			}
			borderMatch = matched / bIdx.length;
			topBorderMatch = topCount > 0 ? topMatched / topCount : 0;
		}

		// * 3. Rule 1: Single dominant solid figure anchored below a genuine top margin / floating title logo
		// *    (topBorderMatch >= 0.70 ensures portraits whose head/hair reaches the top edge are not mistaken for a margin)
		if (borderMatch >= 0.45 && topBorderMatch >= 0.70) {
			const fg = new Uint8Array(area);
			for (let y = m; y < sh; y++) {
				for (let x = m; x < sw - m; x++) {
					const i = y * sw + x;
					const dr = R[i] - br, dg = G[i] - bg, db = B[i] - bb;
					if (dr * dr + dg * dg + db * db > 55 * 55) fg[i] = 1;
				}
			}
			// * Separable 5x5 opening (radius 2) detaches floating logos and thin strokes from the main figure
			const morph1D = (src, horiz, erode) => {
				const out = new Uint8Array(area);
				for (let y = 0; y < sh; y++) {
					for (let x = 0; x < sw; x++) {
						let v = erode ? 1 : 0;
						if (horiz) {
							const x0 = Math.max(0, x - 2), x1 = Math.min(sw - 1, x + 2);
							for (let xx = x0; xx <= x1; xx++) {
								const s = src[y * sw + xx];
								if (erode) { if (!s) { v = 0; break; } }
								else { if (s) { v = 1; break; } }
							}
						} else {
							const y0 = Math.max(0, y - 2), y1 = Math.min(sh - 1, y + 2);
							for (let yy = y0; yy <= y1; yy++) {
								const s = src[yy * sw + x];
								if (erode) { if (!s) { v = 0; break; } }
								else { if (s) { v = 1; break; } }
							}
						}
						out[y * sw + x] = v;
					}
				}
				return out;
			};
			const solid = morph1D(morph1D(morph1D(morph1D(fg, true, true), false, true), true, false), false, false);

			const labels = new Int32Array(area);
			labels.fill(-1);
			const queue = new Int32Array(area);
			const comps = [];
			let cid = 0;
			for (let i = 0; i < area; i++) {
				if (!solid[i] || labels[i] !== -1) continue;
				let qh = 0, qt = 0;
				queue[qt++] = i;
				labels[i] = cid;
				let cnt = 0, minY = sh, maxY = 0, minX = sw, maxX = 0, detSum = 0, lSum = 0, softSum = 0;
				while (qh < qt) {
					const cur = queue[qh++];
					const cy = (cur / sw) | 0, cx = cur - cy * sw;
					cnt++;
					if (cy < minY) minY = cy;
					if (cy > maxY) maxY = cy;
					if (cx < minX) minX = cx;
					if (cx > maxX) maxX = cx;
					detSum += detail[cur];
					lSum += L[cur];
					if (rawG[cur] >= 0.04) softSum++;
					if (cy > 0 && solid[cur - sw] && labels[cur - sw] === -1) { labels[cur - sw] = cid; queue[qt++] = cur - sw; }
					if (cy + 1 < sh && solid[cur + sw] && labels[cur + sw] === -1) { labels[cur + sw] = cid; queue[qt++] = cur + sw; }
					if (cx > 0 && solid[cur - 1] && labels[cur - 1] === -1) { labels[cur - 1] = cid; queue[qt++] = cur - 1; }
					if (cx + 1 < sw && solid[cur + 1] && labels[cur + 1] === -1) { labels[cur + 1] = cid; queue[qt++] = cur + 1; }
				}
				comps.push({
					area: cnt,
					frac: cnt / area,
					minY: minY / sh,
					maxY: (maxY + 1) / sh,
					minX: minX / sw,
					maxX: (maxX + 1) / sw,
					meanDet: detSum / cnt,
					meanL: lSum / cnt,
					meanSoft: softSum / cnt
				});
				cid++;
			}
			comps.sort((a, b) => b.area - a.area);
			// * Exclude flat bright cloud/sky blobs (high luminance + near-zero internal contrast)
			const realComps = comps.filter(c => !(c.meanL > 0.78 && c.meanDet < 0.008));
			if (realComps.length > 0) {
				const main = { ...realComps[0] };
				// * Re-attach head/upper-torso components pinched off at a thin neck by the 5x5 opening
				// * (e.g., slender full-body figures), while never attaching trees or wide
				// * decorations sitting above a full-width group row.
				const mainW = main.maxX - main.minX;
				const mainCX = (main.minX + main.maxX) * 0.5;
				const mergedSet = new Set([0]);
				if (mainW <= 0.65) {
					let merged = true;
					while (merged) {
						merged = false;
						for (let k = 1; k < realComps.length; k++) {
							if (mergedSet.has(k)) continue;
							const c = realComps[k];
							const cW = c.maxX - c.minX;
							const cH = c.maxY - c.minY;
							const cCX = (c.minX + c.maxX) * 0.5;
							const xOverlap = Math.min(main.maxX, c.maxX) - Math.max(main.minX, c.minX);
							if (c.minY < main.minY && c.maxY >= main.minY - 0.015 && xOverlap > 0 &&
								cW <= 0.35 && cH <= 0.25 && Math.abs(cCX - mainCX) <= 0.18) {
								main.minY = Math.min(main.minY, c.minY);
								main.area += c.area;
								main.frac += c.frac;
								mergedSet.add(k);
								merged = true;
							}
						}
					}
				}
				const hasDetail = main.meanDet >= 0.012 || (main.frac >= 0.25 && main.meanSoft >= 0.30 && main.meanL <= 0.65);
				// * Require a genuine figure height (>= 32% tall, top at or above 66%) so a dark collar/neckline
				// * at the bottom edge of a white-haired close-up portrait is never mistaken for a standing figure.
				if (main.frac >= 0.14 && main.frac <= 0.75 && main.minY >= 0.22 && main.minY <= 0.66 && main.maxY >= 0.85 && (main.maxY - main.minY) >= 0.32 && hasDetail) {
					let otherTopArea = 0;
					for (let k = 0; k < realComps.length; k++) {
						if (mergedSet.has(k)) continue;
						const c = realComps[k];
						if (c.minY < main.minY - 0.08 && c.frac >= 0.015) otherTopArea += c.area;
					}
					const otherBigTop = otherTopArea >= main.area * 0.32;
					if (!otherBigTop) {
						const compH = main.maxY - main.minY;
						const targetTop = winFrac >= 0.40
							? main.minY - 0.03 * winFrac
							: main.minY + compH * 0.42 - winFrac * 0.5;
						return Math.max(0, Math.min(1, (targetTop * sh) / room));
					}
				}
				// * Isolated standing figure whose re-attached head sits near the top [0.08..0.22): keep comfortable headroom below top bar
				if (main.frac >= 0.14 && main.frac <= 0.45 && main.minY >= 0.08 && main.minY < 0.22 && main.maxY >= 0.85 && mergedSet.size > 1) {
					const targetTop = Math.max(0, main.minY - 0.07 * winFrac);
					return Math.max(0, Math.min(0.30, (targetTop * sh) / room));
				}
			}
		}

		// * 4. Rule 2: Empty-sky / hazy-void scene rescue (e.g., wide sky/clouds or bright hazy void + small figures below).
		// *    Uses an adaptive gradient floor so low-contrast pastel scenes are not wiped out, stronger center weighting
		// *    so framing structures near the left/right edges fade out, and ignores the outermost 7% title-text strips.
		const trimY = Math.max(pad, Math.round(sh * 0.07));
		const gHist = new Int32Array(256);
		let gCount = 0;
		for (let y = trimY; y < sh - trimY; y++) {
			const off = y * sw;
			for (let x = pad; x < sw - pad; x++) {
				const bin = Math.min(255, (rawG[off + x] * 255) | 0);
				gHist[bin]++;
				gCount++;
			}
		}
		let p95 = 0.3;
		if (gCount > 0) {
			let acc = 0, target = gCount * 0.95;
			for (let b = 0; b < 256; b++) {
				acc += gHist[b];
				if (acc >= target) { p95 = (b + 0.5) / 255; break; }
			}
		}
		const thr = Math.min(0.12, Math.max(0.03, p95 * 0.45));

		const wx = new Float32Array(sw);
		for (let x = 0; x < sw; x++) {
			const w = Math.max(0.05, 1 - Math.abs((x + 0.5) / sw - 0.5) * 2);
			wx[x] = w * Math.sqrt(w);
		}
		const rowE = new Float64Array(sh);
		let totE = 0;
		for (let y = trimY; y < sh - trimY; y++) {
			let s = 0;
			const off = y * sw;
			for (let x = pad; x < sw - pad; x++) {
				const g = rawG[off + x] - thr;
				if (g > 0) s += g * Math.sqrt(g) * wx[x];
			}
			rowE[y] = s;
			totE += s;
		}
		if (totE <= 1e-6) return 0.3;

		const pref = new Float64Array(sh + 1);
		for (let y = 0; y < sh; y++) pref[y + 1] = pref[y] + rowE[y];
		const winEnergy = (s) => {
			const a = s + Math.floor(win * 0.12);
			const b = s + Math.floor(win * 0.84);
			return (0.45 * (pref[s + win] - pref[s]) + 0.55 * (pref[b] - pref[a])) / totE;
		};

		const defE = winEnergy(sDef);
		let bestS = sDef, bestE = defE, bestScore = defE;
		for (let s = 0; s <= room; s++) {
			const e = winEnergy(s);
			const sc = e - 0.06 * Math.abs(s / room - 0.3);
			if (sc > bestScore) { bestScore = sc; bestE = e; bestS = s; }
		}
		const gain = bestE - defE;
		const ratio = bestE / Math.max(defE, 1e-4);
		let emptySide = 1;
		if (bestS > sDef) emptySide = pref[Math.min(bestS, Math.floor(sh * 0.45))] / totE;
		else if (bestS < sDef) emptySide = (totE - pref[Math.max(bestS + win, Math.ceil(sh * 0.55))]) / totE;

		// * Bright featureless upper-center sky/haze check (distinguishes hazy sky with soft bokeh beams from a character's head)
		let brightSky = false;
		if (bestS > sDef) {
			const y0 = Math.floor(sh * 0.10), y1 = Math.floor(sh * 0.50);
			const x0 = Math.floor(sw * 0.25), x1 = Math.floor(sw * 0.75);
			let sumL = 0, sumL2 = 0, darkN = 0, vividN = 0, cnt = 0;
			for (let y = y0; y < y1; y++) {
				const off = y * sw;
				for (let x = x0; x < x1; x++) {
					const i = off + x;
					const lv = L[i];
					sumL += lv; sumL2 += lv * lv;
					if (lv < 0.65) darkN++;
					const mx = Math.max(R[i], G[i], B[i]), mn = Math.min(R[i], G[i], B[i]);
					if (mx > 0 && (mx - mn) / mx > 0.35) vividN++;
					cnt++;
				}
			}
			if (cnt > 0) {
				const meanL = sumL / cnt;
				const stdL = Math.sqrt(Math.max(0, sumL2 / cnt - meanL * meanL));
				brightSky = meanL >= 0.84 && stdL <= 0.10 && (darkN / cnt) <= 0.05 && (vividN / cnt) <= 0.05;
			}
		}

		const allowUp = bestS > sDef || defE <= 0.25 * (winFrac / 0.5625);
		const standardOk = allowUp && gain >= 0.40 && ratio >= 2.0 && emptySide <= 0.08;
		const hazySkyOk = brightSky && emptySide <= 0.28 && ((gain >= 0.35 && ratio >= 2.0) || (winFrac >= 0.65 && gain >= 0.20 && ratio >= 1.35));
		if (standardOk || hazySkyOk) return bestS / room;

		// * 5. Rule 3: Centered graphic / typographic / emblem covers whose upper AND lower margins are quiet.
		// *    Strictly guards against no-face close-up portraits
		// *    (e.g., stylized hair/bangs above eyes + busy collar/hands at the bottom) by checking:
		// *    (1) low-threshold soft gradient density in upper-center (rejects hair/face contours below `thr`),
		// *    (2) vertical compactness & centering of the interior subject (p15 >= 0.36, 0.45 <= p50 <= 0.60, span <= 0.42),
		// *    (3) quiet bottom strip (rejects portraits whose torso/outfit continues to the bottom edge).
		const upperY = Math.round(sh * 0.36);
		const lowerY = Math.round(sh * 0.76);
		const upperFrac = pref[upperY] / totE;
		const lowerEdgeFrac = (totE - pref[lowerY]) / totE;
		if (upperFrac <= 0.15 && lowerEdgeFrac <= 0.28) {
			const ucY0 = Math.max(pad, Math.round(sh * 0.12));
			const ucY1 = Math.min(sh - pad, Math.round(sh * 0.38));
			const ucX0 = Math.max(pad, Math.round(sw * 0.22));
			const ucX1 = Math.min(sw - pad, Math.round(sw * 0.78));
			let softUp = 0, ucCnt = 0;
			for (let y = ucY0; y < ucY1; y++) {
				const off = y * sw;
				for (let x = ucX0; x < ucX1; x++) {
					if (rawG[off + x] >= 0.045) softUp++;
					ucCnt++;
				}
			}
			const bcY0 = Math.max(pad, Math.round(sh * 0.78));
			const bcY1 = Math.min(sh - pad, Math.round(sh * 0.93));
			let softBot = 0, bcCnt = 0;
			for (let y = bcY0; y < bcY1; y++) {
				const off = y * sw;
				for (let x = ucX0; x < ucX1; x++) {
					if (rawG[off + x] >= 0.055) softBot++;
					bcCnt++;
				}
			}
			if ((softUp / Math.max(1, ucCnt)) <= 0.12 && (softBot / Math.max(1, bcCnt)) <= 0.22) {
				const inY0 = Math.max(trimY, Math.round(sh * 0.16));
				const inY1 = Math.max(inY0 + 1, sh - inY0);
				const inX0 = Math.max(pad, Math.round(sw * 0.16));
				const inX1 = Math.max(inX0 + 1, sw - inX0);
				const inRow = new Float64Array(sh);
				let inTot = 0, inUpper = 0;
				for (let y = inY0; y < inY1; y++) {
					let s = 0;
					const off = y * sw;
					for (let x = inX0; x < inX1; x++) {
						const g = rawG[off + x] - thr;
						if (g > 0) s += g * Math.sqrt(g) * wx[x];
					}
					inRow[y] = s;
					inTot += s;
					if (y < upperY) inUpper += s;
				}
				if (inTot > 1e-6 && (inUpper / inTot) <= 0.12) {
					const quant = (q) => {
						let acc = 0;
						for (let y = inY0; y < inY1; y++) {
							acc += inRow[y];
							if (acc >= inTot * q) return (y + 0.5) / sh;
						}
						return inY1 / sh;
					};
					const p15 = quant(0.15);
					const p50 = quant(0.50);
					const p85 = quant(0.85);
					const defCpos = (p50 - sDef / sh) / winFrac;
					if (p15 >= 0.36 && p50 >= 0.45 && p50 <= 0.60 && (p85 - p15) <= 0.42 && defCpos > 0.56) {
						const targetTop = Math.max(0, Math.min(1 - winFrac, p50 - 0.45 * winFrac));
						return Math.min(0.68, targetTop / (1 - winFrac));
					}
				}
			}
		}

		// * 6. Rule 4: Symmetric floating centered emblem/logo over patterned/starburst backdrop.
		// *    Even when background rays have moderate soft gradients, a floating logo leaves BOTH the top 28%
		// *    (<= 6%) and bottom 28% (<= 8%) nearly empty of high-contrast detail (>= 86% concentrated in [28..72%]).
		// *    Portraits whose body/shoulders/outfit anchor to the bottom edge never satisfy bot28 <= 8%.
		const y28 = Math.round(sh * 0.28);
		const y72 = Math.round(sh * 0.72);
		const top28 = pref[y28] / totE;
		const bot28 = (totE - pref[y72]) / totE;
		if (top28 <= 0.06 && bot28 <= 0.08 && (1 - top28 - bot28) >= 0.86) {
			let acc = 0, p50 = 0.5;
			for (let y = y28; y < y72; y++) {
				acc += rowE[y];
				if (acc >= (totE - pref[y28] - (totE - pref[y72])) * 0.50) {
					p50 = (y + 0.5) / sh;
					break;
				}
			}
			const defCpos = (p50 - sDef / sh) / winFrac;
			if (p50 >= 0.44 && p50 <= 0.58 && defCpos > 0.54) {
				const targetTop = Math.max(0, Math.min(1 - winFrac, p50 - 0.45 * winFrac));
				return Math.min(0.68, targetTop / (1 - winFrac));
			}
		}

		// * 7. Rule 5: Top-anchored no-face figure in open sky clipped by the default 0.30 crop (e.g., a slender
		// *    figure standing in open upper sky above a calm middle horizon). Requires sparse upper
		// *    coverage (topSoft <= 0.32, topColFrac <= 0.55) so full-width top kanji/logos or dense close-up hair
		// *    never yank the crop up and push eyes into the lower bar.
		const top42 = pref[Math.round(sh * 0.42)] / totE;
		const midBand = (pref[Math.round(sh * 0.68)] - pref[Math.round(sh * 0.42)]) / totE;
		const clippedTop = pref[Math.min(sh, sDef + 2)] / totE;
		if (top42 >= 0.46 && midBand <= 0.28 && clippedTop >= 0.04) {
			const tsY0 = Math.max(pad, Math.round(sh * 0.08));
			const tsY1 = Math.min(sh - pad, Math.round(sh * 0.42));
			let topSoftCnt = 0, topTotCnt = 0, topActiveCols = 0;
			const topColsTotal = Math.max(1, sw - 2 * pad);
			for (let x = pad; x < sw - pad; x++) {
				let colHits = 0;
				for (let y = tsY0; y < tsY1; y++) {
					const rg = rawG[y * sw + x];
					if (rg >= 0.05) topSoftCnt++;
					if (rg >= 0.08) colHits++;
					topTotCnt++;
				}
				if (colHits >= 4) topActiveCols++;
			}
			const topSoft = topSoftCnt / Math.max(1, topTotCnt);
			const topColFrac = topActiveCols / topColsTotal;
			if (topSoft <= 0.32 && topColFrac <= 0.55) {
				let firstY = 1;
				for (let y = trimY; y < sh - trimY; y++) {
					if (pref[y + 1] >= totE * 0.02) {
						firstY = y / sh;
						break;
					}
				}
				if (firstY <= (sDef / sh) + 0.02) {
					const targetTop = Math.max(0, firstY - 0.07);
					return Math.max(0, Math.min(0.30, targetTop / (1 - winFrac)));
				}
			}
		}

		// * 8. Rule 6: Stylized / tilted / sunglasses / dual close-up portraits where LBP face cascade misses
		// *    and top hair/hats/bangs sit in [0.16..0.44] (very low skin) while eyes + cheeks + chin occupy
		// *    [0.44..0.90] (strong face skin + dominant lower detail). Shifts the crop down so eyes sit cleanly
		// *    centered above the ~20% lower bar instead of getting buried in the waveform/controls.
		const midLowDetail = (pref[Math.round(sh * 0.90)] - pref[Math.round(sh * 0.44)]) / totE;
		if (bestS / room >= 0.70 && ratio >= 1.18 && midLowDetail >= 0.48) {
			const sx0 = Math.max(pad, Math.round(sw * 0.06));
			const sx1 = Math.min(sw - pad, Math.round(sw * 0.94));
			const isSkinPx = (idx) => {
				const r = R[idx], g = G[idx], b = B[idx];
				if (borderMatch >= 0.45) {
					const dr = r - br, dg = g - bg, db = b - bb;
					if (dr * dr + dg * dg + db * db <= 45 * 45) return false;
				}
				const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
				return mx >= 170 && (mx - mn) < 0.34 * mx && r >= g - 10 && r >= b - 12;
			};
			const skinBand = (y0f, y1f) => {
				const ya = Math.max(pad, Math.round(sh * y0f));
				const yb = Math.min(sh - pad, Math.round(sh * y1f));
				let s = 0, n = 0;
				for (let y = ya; y < yb; y++) {
					const off = y * sw;
					for (let x = sx0; x < sx1; x++) {
						if (isSkinPx(off + x)) s++;
						n++;
					}
				}
				return s / Math.max(1, n);
			};
			const uSkin = skinBand(0.16, 0.44);
			const mSkin = skinBand(0.48, 0.72);
			const lSkin = skinBand(0.58, 0.88);
			if (uSkin <= 0.09 && mSkin >= 0.14 && lSkin >= 0.16 && lSkin <= 0.80 && mSkin >= uSkin * 2.5 && lSkin >= uSkin * 3.0) {
				let sy = 0, swTot = 0;
				const cy0 = Math.max(pad, Math.round(sh * 0.25));
				const cy1 = Math.min(sh - pad, Math.round(sh * 0.90));
				for (let y = cy0; y < cy1; y++) {
					const off = y * sw;
					for (let x = sx0; x < sx1; x++) {
						if (isSkinPx(off + x)) {
							sy += (y + 0.5) / sh;
							swTot++;
						}
					}
				}
				const skinY = swTot > 40 ? sy / swTot : 0;
				if (skinY >= 0.64) {
					const eyeY = skinY - 0.12;
					const targetTop = eyeY - (winFrac >= 0.40 ? 0.42 * winFrac : 0.50 * winFrac);
					return Math.max(0.30, Math.min(0.86, targetTop / (1 - winFrac)));
				}
			}
		}

		// * 9. Rule 7: Narrow eye-band fallback (chibi/pastel portraits with sharp mid-lower eye line above skin)
		const bandH = Math.max(4, Math.round(sh * 0.125));
		const midX = sw >> 1;
		const lX0 = Math.max(pad, Math.floor(sw * 0.18));
		const rX1 = Math.min(sw - pad, Math.ceil(sw * 0.82));
		const rowLeft = new Float64Array(sh);
		const rowRight = new Float64Array(sh);
		for (let y = trimY; y < sh - trimY; y++) {
			const off = y * sw;
			let ls = 0, rs = 0;
			for (let x = lX0; x < midX; x++) {
				const g = rawG[off + x] - thr;
				if (g > 0) ls += g * Math.sqrt(g) * wx[x];
			}
			for (let x = midX; x < rX1; x++) {
				const g = rawG[off + x] - thr;
				if (g > 0) rs += g * Math.sqrt(g) * wx[x];
			}
			rowLeft[y] = ls;
			rowRight[y] = rs;
		}
		let peakY0 = trimY, peakSum = 0;
		for (let y = trimY; y <= sh - trimY - bandH; y++) {
			const bs = pref[y + bandH] - pref[y];
			if (bs > peakSum) { peakSum = bs; peakY0 = y; }
		}
		const peakShare = peakSum / totE;
		const peakCenter = (peakY0 + bandH * 0.5) / sh;
		const effH = Math.max(1, sh - 2 * trimY);
		const peakConc = peakShare / (bandH / effH);
		if (peakCenter >= 0.46 && peakCenter <= 0.70 && peakShare >= 0.38 && peakConc >= 2.6) {
			let lSum = 0, rSum = 0;
			for (let y = peakY0; y < peakY0 + bandH; y++) { lSum += rowLeft[y]; rSum += rowRight[y]; }
			const lrBal = Math.min(lSum, rSum) / Math.max(lSum, rSum, 1e-6);
			const defPosInWin = (peakCenter * sh - sDef) / win;
			if (lrBal >= 0.45 && defPosInWin > 0.62) {
				const yS0 = Math.min(sh - 1, Math.floor((peakCenter + 0.04) * sh));
				const yS1 = Math.min(sh, Math.ceil((peakCenter + 0.22) * sh));
				const xS0 = Math.floor(sw * 0.25), xS1 = Math.ceil(sw * 0.75);
				let skinN = 0, totalN = 0;
				for (let y = yS0; y < yS1; y++) {
					const off = y * sw;
					for (let x = xS0; x < xS1; x++) {
						const i = off + x;
						const r = R[i], g = G[i], b = B[i];
						const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
						if (mx >= 165 && mx - mn < 0.30 * mx && r >= g - 8 && r >= b - 8) skinN++;
						totalN++;
					}
				}
				if (totalN > 0 && skinN / totalN >= 0.35) {
					const targetInWin = winFrac >= 0.40 ? 0.52 : 0.50;
					const targetTop = peakCenter - targetInWin * winFrac;
					return Math.max(0, Math.min(1, (targetTop * sh) / room));
				}
			}
		}

		return 0.3;
	},

	/** @returns {string} A cache key part for the crop in effect (changes when the user picks another position). */
	cacheKey(metadb) {
		return this.position(metadb);
	}
};
