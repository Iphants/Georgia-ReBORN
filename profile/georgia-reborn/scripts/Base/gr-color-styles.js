/////////////////////////////////////////////////////////////////////////////////
// * Georgia-ReBORN: A Clean - Full Dynamic Color Reborn - Foobar2000 Player * //
// * Description:    Georgia-ReBORN Color Styles                             * //
// * Author:         TT                                                      * //
// * Website:        https://github.com/TT-ReBORN/Georgia-ReBORN             * //
// * Version:        3.0-x64-DEV                                             * //
// * Dev. started:   22-12-2017                                              * //
// * Last change:    04-07-2026                                              * //
/////////////////////////////////////////////////////////////////////////////////


'use strict';


//////////////////////
// * COLOR STYLES * //
//////////////////////
/**
 * A class that provides the full collection of all style colors and its methods.
 */
class ColorStyles {
	/**
	 * Creates the `ColorStyles` instance and initializes theme preferences.
	 */
	constructor() {
		grAlias.update();
	}

	// * PRIVATE METHODS - STYLE BLENDING * //
	// #region PRIVATE METHODS - STYLE BLENDING
	/**
	 * Calculates contrast-adaptive alpha using smooth perceptual models.
	 * @param {number} bgLum - The background luminance (0-1).
	 * @param {number} imgLum - The image luminance (0-1).
	 * @param {number} contrast - The absolute luminance difference.
	 * @param {boolean} imageBrighter - True if image is brighter than background.
	 * @returns {number} The base adaptive alpha (before theme/saturation modifiers).
	 * @private
	 */
	_calculateContrastAdaptiveAlpha(bgLum, imgLum, contrast, imageBrighter) {
		// * EXTREME LUMINANCE PROTECTION * //
		const safeBgLum = Math.max(0.01, Math.min(0.99, bgLum));

		// * CORE PERCEPTUAL CONTRAST * //
		// Stevens' Power Law: exponent 0.42 empirically tuned for smooth alpha transitions
		const perceptualContrast = contrast ** 0.42;

		// * BASE ALPHA CALCULATION * //
		const MIN_ALPHA = 50;  // ~20%
		const MAX_ALPHA = 190; // ~75%
		const contrastFactor = 1 - perceptualContrast;
		const baseAlpha = MIN_ALPHA + (contrastFactor * (MAX_ALPHA - MIN_ALPHA));

		// * NEAR-IDENTICAL LUMINANCE SPECIAL CASE * //
		const similarityBoost = contrast < 0.05 ? Sigmoid(0.05 - contrast, 20, 0.025, 1.0, 1.35) : 1.0;

		// * LUMINANCE ZONE ADJUSTMENTS * //
		let zoneModifier = 1.0;

		if (safeBgLum < 0.18) {
			// Dark backgrounds
			if (imageBrighter) {
				// Brighter image on dark bg: reduce alpha with gradient approach
				const baseReduction = Sigmoid(safeBgLum, 15, 0.10, 0.55, 0.80);
				const intensity = Sigmoid(contrast, 12, 0.3);
				const extremeContrast = contrast > 0.30 ? 0.75 : 0.0;
				zoneModifier = baseReduction + (0.2 * (1 - intensity)) + extremeContrast;
			} else {
				// Dark on dark: boost alpha for visibility
				zoneModifier = Sigmoid(0.08 - contrast, 15, 0, 1.0, 1.3);
			}
		}
		else if (safeBgLum > 0.5) {
			// Light backgrounds
			if (!imageBrighter) {
				// Darker image on light bg: boost alpha based on contrast
				const intensity = Sigmoid(contrast, 10, 0.3);
				zoneModifier = 1.0 + (0.2 * intensity);
			} else {
				// Light on light: reduce alpha for low contrast
				zoneModifier = Sigmoid(0.08 - contrast, 12, 0, 0.95, 1.10);
			}
		}
		else {
			// Mid-tones (0.18 - 0.5): optimal range, slight edge boost
			const distFromCenter = Math.abs(safeBgLum - 0.34);
			zoneModifier = Sigmoid(distFromCenter, 8, 0.08, 1.0, 1.15);
		}

		// * BRIGHT IMAGE PROTECTION * //
		// Reduce alpha when overlaying very bright images to prevent excessive background brightening
		let brightModifier = 1.0;
		if (imgLum > 0.65) {
			const brightPenalty = Sigmoid(imgLum, 20, 0.65);
			const maxPenalty = safeBgLum < 0.25 ? 0.15 : 0.27;
			brightModifier = 1.0 - (maxPenalty * brightPenalty);
		}

		return baseAlpha * zoneModifier * similarityBoost * brightModifier;
	}

	/**
	 * Calculates perceptually optimal blur coordinated with alpha.
	 * @param {number} bgLum - The background luminance (0-1).
	 * @param {number} imgLum - The image luminance (0-1).
	 * @param {number} contrast - The luminance contrast (absolute difference).
	 * @param {number} calculatedAlpha - The pre-calculated alpha for coordination.
	 * @param {number} [imgSaturation] - The optional image saturation (0-100) for adjustment.
	 * @returns {number} The optimal blur radius in pixels.
	 * @private
	 */
	_calculatePerceptualBlur(bgLum, imgLum, contrast, calculatedAlpha, imgSaturation = null) {
		// *  PERFORMANCE SCALING * //
		// StackBlur is O(r * w * h). Scale blur cap based on resolution.

		const MAX_BLUR_CAP =
			grm.ui.wh > 2000 ? 220 : // 4K Standard
			grm.ui.wh > 1400 ? 200 : // 1440p
			180;                     // 1080p and below

		// * BASE BLUR FROM CONTRAST * //
		// High contrast = higher blur (soften jarring transitions)
		const MIN_BLUR = 140;
		const contrastBlur = MIN_BLUR + (contrast ** 0.7 * (MAX_BLUR_CAP - MIN_BLUR));

		// *  LUMINANCE ZONE SMOOTHING * //
		let zoneModifier = 1.0;

		if (bgLum < 0.12) {
			// Very dark backgrounds: increase blur for smooth, abstract appearance
			zoneModifier = Sigmoid(0.12 - bgLum, 15, 0.06, 1.0, 1.15);
		}
		else if (bgLum >= 0.18 && bgLum <= 0.5) {
			// Mid-tones: optimal blur range (peak at perceptual middle ~0.34)
			const distFromPeak = Math.abs(bgLum - 0.34);
			zoneModifier = 1.1 + (0.1 * Sigmoid(1 - distFromPeak * 5, 6, 0.5));
		}
		else if (bgLum > 0.6) {
			// Light backgrounds: moderate blur reduction
			zoneModifier = 0.92;
		}

		// * ALPHA COORDINATION * //
		// Lower alpha = slightly more blur for visual cohesion
		const alphaFactor = calculatedAlpha / 255;
		const alphaModifier = 0.95 + (0.1 * (1 - alphaFactor));

		// * EXTREME LOW CONTRAST BOOST * //
		// Very low contrast needs extra blur for any visual separation
		const contrastBoost = contrast < 0.03 ? Sigmoid(0.03 - contrast, 25, 0.015, 1.0, 1.12) : 1.0;

		// * SATURATION-BASED BLUR REDUCTION * //
		// Highly saturated images: reduce blur to preserve vibrancy
		const satModifier = imgSaturation > 60 ? 0.88 + 0.12 * (1 - Sigmoid(imgSaturation, 0.08, 70)) : 1.0;
		const finalBlur = contrastBlur * zoneModifier * alphaModifier * contrastBoost * satModifier;

		return Math.round(Math.max(100, Math.min(MAX_BLUR_CAP, finalBlur)));
	}

	/**
	 * Creates the osu!-style cover background used in place of the blended image. Two kinds:
	 * - Normal: the cover at full window resolution, covered by a veil tinted with the cover's main color.
	 *   How much of it is cropped depends on the Fit setting: 'fill' (blurred by the Blur setting), 'fit' or 'auto'.
	 * - Duotone (see grm.ui.useOsuDuotoneBackdrop()): a two-color print of the cover, see _buildDuotoneCoverBg().
	 *
	 * Also keeps the layers in `this.coverBgParts`, sets `grm.ui.coverBgKey` and adapts the text colors to the new
	 * background (adaptOsuBarColors). Runs when the cover, window size, panel or a setting changes, not on every paint.
	 * @param {GdiBitmap} image - The album art.
	 * @param {number} imageW - The window width.
	 * @param {number} imageH - The window height.
	 * @returns {GdiBitmap|null} The background image.
	 * @private
	 */
	_formatCoverBgImage(image, imageW, imageH) {
		try {
			const profile = grm.debug.showDebugTiming || grCfg.settings.showDebugPerformanceOverlay;
			grm.debug.setDebugProfile(profile, 'create', 'osu bg');
			OsuCrop.resetTiming();

			// * Crop to fill the window. On covers taller than the window, OsuCrop picks which part stays visible.
			const imgRatio = image.Width / image.Height;
			const winRatio = imageW / imageH;
			let sx = 0;
			let sy = 0;
			let srcW = image.Width;
			let srcH = image.Height;
			if (imgRatio > winRatio) {
				srcW = Math.round(image.Height * winRatio);
				sx = Math.round((image.Width - srcW) / 2);
			} else {
				srcH = Math.round(image.Width / winRatio);
				sy = Math.round(OsuCrop.startY(grm.ui.initMetadb(), image, srcH)); // * Subject a bit above the middle: the lower bar covers the bottom
			}

			const veilColor = this.getCoverVeilColor(image, sx, sy, srcW, srcH);
			const makePart = (scale, blur, veilAlpha) => {
				const w = Math.max(1, Math.round(imageW * scale));
				const h = Math.max(1, Math.round(imageH * scale));
				const img = gdi.CreateImage(w, h);
				let g = img.GetGraphics();
				// * Full-size layer: best resampling, drawn edge to edge (an offset would shift it by a pixel)
				g.SetInterpolationMode(scale >= 1 ? InterpolationMode.HighQualityBicubic : InterpolationMode.HighQualityBilinear);
				if (scale >= 1) g.DrawImage(image, 0, 0, w, h, sx, sy, srcW, srcH);
				else g.DrawImage(image, -1, -1, w + 2, h + 2, sx, sy, srcW, srcH);
				img.ReleaseGraphics(g);
				const r = Math.max(0, Math.round(blur * scale));
				if (r > 0) img.StackBlur(r);
				g = img.GetGraphics();
				g.FillSolidRect(0, 0, w, h, RGBtoRGBA(veilColor, Clamp(veilAlpha, 0, 255)));
				img.ReleaseGraphics(g);
				return img;
			};

			// * Fit: the whole cover centered (far less zoom, so it stays sharp) over a blurred fill of itself,
			// * its edges fading into the fill so there are no hard lines. The Blur setting applies to Fill only.
			// * With a zoom between fit and fill (Auto), the cover gets wider than in Fit and only its overflow is cropped,
			// * at the same crop position as Fill.
			const makeFitPart = (veilAlpha, zoom) => {
				const w = imageW;
				const h = imageH;
				const out = gdi.CreateImage(w, h);

				const fw = Math.max(1, Math.round(w * 0.25));
				const fh = Math.max(1, Math.round(h * 0.25));
				const fill = gdi.CreateImage(fw, fh);
				let g = fill.GetGraphics();
				g.SetInterpolationMode(InterpolationMode.HighQualityBilinear);
				g.DrawImage(image, -1, -1, fw + 2, fh + 2, sx, sy, srcW, srcH);
				fill.ReleaseGraphics(g);
				fill.StackBlur(14);

				const s = zoom || Math.min(w / image.Width, h / image.Height);
				const cw = Math.max(1, Math.min(w, Math.round(image.Width * s)));
				const ch = Math.max(1, Math.min(h, Math.round(image.Height * s)));
				const cx = Math.round((w - cw) / 2);
				const cy = Math.round((h - ch) / 2);
				const csw = Math.min(image.Width, cw / s);
				const csh = Math.min(image.Height, ch / s);
				const csx = (image.Width - csw) / 2;
				const csy = csh < image.Height ? OsuCrop.startY(grm.ui.initMetadb(), image, csh) : 0;
				const cover = gdi.CreateImage(cw, ch);
				const cg = cover.GetGraphics();
				cg.SetInterpolationMode(InterpolationMode.HighQualityBicubic);
				cg.DrawImage(image, 0, 0, cw, ch, csx, csy, csw, csh);
				cover.ReleaseGraphics(cg);

				// * Mask: black keeps, white hides. Fade only the edges that do not touch the window edge.
				const mask = gdi.CreateImage(cw, ch);
				const mg = mask.GetGraphics();
				mg.FillSolidRect(0, 0, cw, ch, 0xff000000);
				const fx = Math.max(1, Math.round(cw * 0.1));
				const fy = Math.max(1, Math.round(ch * 0.1));
				const hide = 0xffffffff;
				const keep = 0x00ffffff;
				if (cx > 1) {
					mg.FillGradRect(0, 0, fx + 1, ch, 0, hide, keep, 1);
					mg.FillGradRect(cw - fx - 1, 0, fx + 1, ch, 0, keep, hide, 1);
				}
				if (cy > 1) {
					mg.FillGradRect(0, 0, cw, fy + 1, 90, hide, keep, 1);
					mg.FillGradRect(0, ch - fy - 1, cw, fy + 1, 90, keep, hide, 1);
				}
				mask.ReleaseGraphics(mg);
				cover.ApplyMask(mask);

				g = out.GetGraphics();
				g.SetInterpolationMode(InterpolationMode.Bilinear);
				g.DrawImage(fill, -2, -2, w + 4, h + 4, 0, 0, fw, fh);
				g.DrawImage(cover, cx, cy, cw, ch, 0, 0, cw, ch);
				g.FillSolidRect(0, 0, w, h, RGBtoRGBA(veilColor, Clamp(veilAlpha, 0, 255)));
				out.ReleaseGraphics(g);
				if (typeof fill.Dispose === 'function') fill.Dispose();
				if (typeof cover.Dispose === 'function') cover.Dispose();
				if (typeof mask.Dispose === 'function') mask.Dispose();
				return out;
			};

			// * Auto: as much zoom as looks good, between Fit (whole cover) and Fill (window covered):
			// * - at most 2x enlargement, more turns blurry;
			// * - the biggest detected face at most 28% of the window height, so close-ups don't turn into a giant face;
			// * - no face found (stylised close-ups, back views, no people): at least 72% of the cover height stays visible.
			// * Close to Fill it just fills; otherwise the cover is shown wider than Fit over its blurred fill.
			const fillScale = Math.max(imageW / image.Width, imageH / image.Height);
			const fitScale = Math.min(imageW / image.Width, imageH / image.Height);
			const mode = grSet.styleCoverBgOsuFit || 'auto';
			let zoom = mode === 'fit' ? fitScale : fillScale;
			if (mode === 'auto') {
				const faces = OsuCrop.faces(grm.ui.initMetadb(), image);
				const faceH = faces.reduce((m, f) => Math.max(m, f[3]), 0) * image.Height;
				zoom = Math.min(zoom, 2);
				zoom = Math.min(zoom, faceH > 0 ? imageH * 0.28 / faceH : imageH / (image.Height * 0.72));
				// * Multi-row group covers: if detected faces span vertically taller than the crop window,
				// * ease zoom out just enough (up to 88% height) so upper and lower rows both stay in frame.
				if (faces.length >= 2) {
					let minY = 1, maxY = 0;
					for (const f of faces) {
						if (f[1] < minY) minY = f[1];
						if (f[1] + f[3] > maxY) maxY = f[1] + f[3];
					}
					const neededFrac = Math.min(0.88, (maxY - minY) + 0.08);
					zoom = Math.min(zoom, imageH / (image.Height * neededFrac));
				}
				zoom = Math.max(fitScale, zoom);
				if (zoom >= fillScale * 0.97) zoom = fillScale;
			}
			const useFit = zoom < fillScale;
			if (grCfg.settings.showDebugThemeLog) {
				console.log(`osu bg => cover ${image.Width}x${image.Height}, fill zoom ${fillScale.toFixed(2)}x, mode ${mode} -> zoom ${zoom.toFixed(2)}x (${useFit ? 'fit' : 'fill'})`);
			}

			const disposeParts = (parts) => {
				if (!parts) return;
				if (parts.sharp && typeof parts.sharp.Dispose === 'function') parts.sharp.Dispose();
				if (parts.frost && typeof parts.frost.Dispose === 'function') parts.frost.Dispose();
				if (parts.flat && typeof parts.flat.Dispose === 'function') parts.flat.Dispose();
				if (parts.sample && typeof parts.sample.Dispose === 'function') parts.sample.Dispose();
			};

			// * Showcase / Details / Biography mode: render a cohesive 3-stop duotone print backdrop graded to the cover's
			// * true chromatic ink hue so sharp album art, disc art, and reading panels never collide with a duplicate sharp cover.
			if (grm.ui.useOsuDuotoneBackdrop()) {
				const duotone = this._buildDuotoneCoverBg(image, imageW, imageH, sx, sy, srcW, srcH);
				if (duotone) {
					disposeParts(this.coverBgParts);
					this.coverBgParts = duotone;
					const layout = grm.ui.getCoverBgFrostLayout();
					grm.ui.coverBgKey = `${layout.top}|${layout.lower}|${layout.panelX}|${layout.panel}|${grm.ui.displayBiography ? 'art-bio' : 'art'}`;
					const out = this.composeCoverBg(layout);
					if (out) this.adaptOsuBarColors(out);
					grm.debug.setDebugProfile(false, 'print', 'osu bg');
					OsuCrop.showTiming();
					return out;
				}
			}

			// * Sharp part shows in open areas, frosted part sits behind text (panels, lower bar) like osu!'s panels
			const frostVal = Clamp(grSet.styleCoverBgOsuFrost || 0, 0, 255);
			const frostRatio = Clamp(frostVal / 225, 0, 1);
			const frostScale = frostRatio > 0 && frostRatio <= 0.65 ? 0.5 : 0.25;
			const frostBlur = frostVal > 0 ? Math.max(4, Math.round(52 * frostRatio * frostRatio)) : 0;
			disposeParts(this.coverBgParts);
			this.coverBgParts = {
				w: imageW,
				h: imageH,
				sharp: useFit ?
					makeFitPart(grSet.styleCoverBgOsuDim, zoom) :
					makePart(1, grSet.styleCoverBgOsuBlur || 0, grSet.styleCoverBgOsuDim), // * Full resolution: half-res + upscale looked blocky
				frost: frostVal > 0 ? makePart(frostScale, frostBlur, frostVal) : null
			};
			const layout = grm.ui.getCoverBgFrostLayout();
			grm.ui.coverBgKey = `${layout.top}|${layout.lower}|${layout.panelX}|${layout.panel}|bg`;
			const out = this.composeCoverBg(layout);
			if (out) this.adaptOsuBarColors(out);

			grm.debug.setDebugProfile(false, 'print', 'osu bg');
			OsuCrop.showTiming();
			return out;
		}
		catch (e) {
			console.log('>>> Error => _formatCoverBgImage failed!', e);
			return null;
		}
	}

	/**
	 * Builds a crisp 3-stop risograph / editorial duotone print backdrop for osu! mode. Used when
	 * "Show album art on the left" is enabled and in the Details and Biography panels
	 * (see grm.ui.useOsuDuotoneBackdrop()). Keeps the shapes of the cover with only a light blur,
	 * picks the cover's dominant ink hue (ignoring muddy, desaturated beige/skin tones) and lifts the shadow ink
	 * of bright covers into a clean pastel range, so dark spots don't look like gray-brown stains.
	 * @param {GdiBitmap} image - Source album art.
	 * @param {number} imageW - Window width.
	 * @param {number} imageH - Window height.
	 * @param {number} sx - Crop X.
	 * @param {number} sy - Crop Y.
	 * @param {number} srcW - Crop width.
	 * @param {number} srcH - Crop height.
	 * @returns {{w: number, h: number, sharp: GdiBitmap, frost: GdiBitmap}|null}
	 * @private
	 */
	_buildDuotoneCoverBg(image, imageW, imageH, sx, sy, srcW, srcH) {
		try {
			const srcStats = this.sampleRegionLuma(image, sx, sy, srcW, srcH);
			const meanL = srcStats ? srcStats.mean : 0.45;
			const isBright = meanL >= 0.56;

			// * 1. Pick the cover's true dominant chromatic ink hue from a tiny 48x48 sample of the full cover,
			// *    favoring vivid intentional artwork colors and penalizing pale beige/skin tones so warm pastel
			// *    covers get clean rose/blue ink instead of muddy brown-gray.
			let inkH = 215;
			let inkS = 14;
			try {
				const hSample = gdi.CreateImage(48, 48);
				if (hSample) {
					const hg = hSample.GetGraphics();
					hg.SetInterpolationMode(InterpolationMode.Bilinear);
					hg.DrawImage(image, 0, 0, 48, 48, 0, 0, image.Width, image.Height);
					hSample.ReleaseGraphics(hg);
					const hData = typeof hSample.GetPixelData === 'function' ? hSample.GetPixelData('rgba32') : null;
					if (hData && hData.length >= 48 * 48 * 4) {
						const hStride = Math.floor(hData.length / 48);
						const bins = new Float32Array(36);
						const satSum = new Float32Array(36);
						const wSum = new Float32Array(36);
						for (let y = 0; y < 48; y++) {
							const row = y * hStride;
							for (let x = 0; x < 48; x++) {
								const o = row + x * 4;
								const r = hData[o], g = hData[o + 1], b = hData[o + 2];
								const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
								const d = mx - mn;
								if (d < 22) continue;
								const rf = r / 255, gf = g / 255, bf = b / 255;
								const l = (mx + mn) / 510;
								if (l < 0.12 || l > 0.90) continue;
								const df = d / 255;
								const s = l > 0.5 ? df / (2 - (mx + mn) / 255) : df / ((mx + mn) / 255);
								if (s < 0.22) continue;
								let h = mx === r ? (gf - bf) / df + (gf < bf ? 6 : 0)
									: mx === g ? (bf - rf) / df + 2
									: (rf - gf) / df + 4;
								h = (h * 60 + 360) % 360;
								let w = df * (0.4 + 0.6 * s);
								// * Downweight pale peachy-beige skin tones so they don't beat vivid hair/accent hues
								if (h >= 10 && h <= 38 && l > 0.72) w *= 0.25;
								const bi = Math.floor(h / 10) % 36;
								bins[bi] += w;
								satSum[bi] += s * 100 * w;
								wSum[bi] += w;
							}
						}
						let bestI = -1, bestV = 0;
						for (let i = 0; i < 36; i++) {
							const v = 0.25 * bins[(i + 35) % 36] + 0.50 * bins[i] + 0.25 * bins[(i + 1) % 36];
							if (v > bestV) { bestV = v; bestI = i; }
						}
						if (bestI >= 0 && bestV > 0.1) {
							inkH = (bestI + 0.5) * 10;
							inkS = wSum[bestI] > 0 ? satSum[bestI] / wSum[bestI] : 45;
						}
					}
				}
			} catch (e) {
				const accent = grCol.primary !== undefined ? grCol.primary : grCol.bg;
				const hsl = RGBtoHSL(GetRed(accent), GetGreen(accent), GetBlue(accent));
				inkH = hsl.h;
				inkS = hsl.s;
			}

			// * 2. Clean 3-stop risograph/silkscreen tonal ramp (vivid airy ink on bright covers, rich deep ink on dark)
			const c0 = isBright
				? HSLtoRGB(inkH, Clamp(Math.round(inkS * 0.74), 30, 58), 64)
				: HSLtoRGB(inkH, Clamp(Math.round(inkS * 0.65), 22, 48), 9);
			const c1 = isBright
				? HSLtoRGB(inkH, Clamp(Math.round(inkS * 0.56), 22, 44), 82)
				: HSLtoRGB(inkH, Clamp(Math.round(inkS * 0.76), 28, 58), 23);
			const c2 = isBright
				? HSLtoRGB(inkH, Clamp(Math.round(inkS * 0.26), 8, 20), 95)
				: HSLtoRGB(inkH, Clamp(Math.round(inkS * 0.58), 20, 44), 44);

			// * 3. Work at 1/2 resolution with a light blur (about 0.45% of the window width on screen) so silhouettes stay sharp
			const bw = Math.max(64, Math.round(imageW / 2) & ~3);
			const bh = Math.max(36, Math.round(imageH / 2));
			const work = gdi.CreateImage(bw, bh);
			let wg = work.GetGraphics();
			wg.SetInterpolationMode(InterpolationMode.HighQualityBilinear);
			wg.DrawImage(image, -1, -1, bw + 2, bh + 2, sx, sy, srcW, srcH);
			work.ReleaseGraphics(wg);

			const bokehR = Math.max(2, Math.round(bw * 0.0045));
			work.StackBlur(bokehR);

			let duoSmall = null;
			if (typeof work.GetPixelData === 'function' && typeof gdi.CreateImageFromPixelData === 'function') {
				const data = work.GetPixelData('bgra32');
				if (data && data.length >= bw * bh * 4) {
					const stride = Math.floor(data.length / bh);
					// * Gentle percentiles (p04..p95) preserve sculptural silhouette without crushing small dark stickers into blotches
					const hist = new Uint32Array(256);
					let samples = 0;
					for (let y = 0; y < bh; y += 2) {
						const row = y * stride;
						for (let x = 0; x < bw; x += 2) {
							const o = row + x * 4;
							const lum = (29 * data[o] + 150 * data[o + 1] + 77 * data[o + 2]) >> 8;
							hist[lum]++;
							samples++;
						}
					}
					let pLo = 16, pHi = 240, acc = 0;
					const tLow = samples * 0.04, tHigh = samples * 0.95;
					for (let i = 0; i < 256; i++) {
						acc += hist[i];
						if (acc >= tLow) { pLo = i; break; }
					}
					acc = 0;
					for (let i = 0; i < 256; i++) {
						acc += hist[i];
						if (acc >= tHigh) { pHi = i; break; }
					}
					const invSpan = 1 / Math.max(64, pHi - pLo);

					const r0 = GetRed(c0), g0 = GetGreen(c0), b0 = GetBlue(c0);
					const r1 = GetRed(c1), g1 = GetGreen(c1), b1 = GetBlue(c1);
					const r2 = GetRed(c2), g2 = GetGreen(c2), b2 = GetBlue(c2);
					const lutR = new Uint8Array(256);
					const lutG = new Uint8Array(256);
					const lutB = new Uint8Array(256);
					for (let i = 0; i < 256; i++) {
						let u = Clamp((i - pLo) * invSpan, 0, 1);
						if (isBright) u = Math.pow(u, 0.80);
						const sCurve = u * u * (3 - 2 * u);
						const t = 0.48 * sCurve + 0.52 * u;
						const omt = 1 - t;
						const w0 = omt * omt;
						const w1 = 2 * omt * t;
						const w2 = t * t;
						lutR[i] = Math.round(w0 * r0 + w1 * r1 + w2 * r2);
						lutG[i] = Math.round(w0 * g0 + w1 * g1 + w2 * g2);
						lutB[i] = Math.round(w0 * b0 + w1 * b1 + w2 * b2);
					}

					const outBuf = new data.constructor(bw * bh * 4);
					let dst = 0;
					for (let y = 0; y < bh; y++) {
						const row = y * stride;
						for (let x = 0; x < bw; x++) {
							const o = row + x * 4;
							const lum = (29 * data[o] + 150 * data[o + 1] + 77 * data[o + 2]) >> 8;
							outBuf[dst++] = lutB[lum];
							outBuf[dst++] = lutG[lum];
							outBuf[dst++] = lutR[lum];
							outBuf[dst++] = 255;
						}
					}
					try {
						duoSmall = gdi.CreateImageFromPixelData(outBuf, bw, bh, 'bgra32');
					} catch (e) {
						duoSmall = null;
					}
				}
			}

			// * Fallback (without CreateImageFromPixelData): native ApplyMask 2-stop duotone
			if (!duoSmall) {
				duoSmall = gdi.CreateImage(bw, bh);
				const dg = duoSmall.GetGraphics();
				dg.FillSolidRect(0, 0, bw, bh, c2);
				const shLayer = gdi.CreateImage(bw, bh);
				const sg = shLayer.GetGraphics();
				sg.FillSolidRect(0, 0, bw, bh, c0);
				shLayer.ReleaseGraphics(sg);
				shLayer.ApplyMask(work);
				dg.DrawImage(shLayer, 0, 0, bw, bh, 0, 0, bw, bh);
				duoSmall.ReleaseGraphics(dg);
			}

			// * 4. Upscale to exact window size + a soft one-color wash behind the content: over the right side in Biography
			// *    (text), over the left side otherwise (album art / Details)
			const sharp = gdi.CreateImage(imageW, imageH);
			let g = sharp.GetGraphics();
			g.SetInterpolationMode(InterpolationMode.HighQualityBilinear);
			g.DrawImage(duoSmall, -2, -2, imageW + 4, imageH + 4, 0, 0, bw, bh);
			const anchorCol = isBright ? c2 : c0;
			if (grm.ui.displayBiography) {
				const washX = Math.round(imageW * 0.44);
				g.FillGradRect(washX, 0, imageW - washX, imageH, 0, RGBtoRGBA(anchorCol, 0), RGBtoRGBA(anchorCol, isBright ? 76 : 96), 1);
			} else {
				g.FillGradRect(0, 0, Math.round(imageW * 0.54), imageH, 0, RGBtoRGBA(anchorCol, isBright ? 72 : 94), RGBtoRGBA(anchorCol, 0), 1);
			}
			sharp.ReleaseGraphics(g);

			// * 5. Matching frosted duotone layer for lower bar and panels
			const frostVal = Clamp(grSet.styleCoverBgOsuFrost || 0, 0, 255);
			let frost = null;
			if (frostVal > 0) {
				const fw = Math.max(1, Math.round(imageW * 0.25));
				const fh = Math.max(1, Math.round(imageH * 0.25));
				frost = gdi.CreateImage(fw, fh);
				g = frost.GetGraphics();
				g.SetInterpolationMode(InterpolationMode.HighQualityBilinear);
				g.DrawImage(duoSmall, -1, -1, fw + 2, fh + 2, 0, 0, bw, bh);
				frost.ReleaseGraphics(g);
				frost.StackBlur(5);
				g = frost.GetGraphics();
				const frostAlpha = Clamp(Math.round(frostVal * 0.45), 0, 130);
				if (frostAlpha > 0) g.FillSolidRect(0, 0, fw, fh, RGBtoRGBA(anchorCol, frostAlpha));
				frost.ReleaseGraphics(g);
			}

			return { w: imageW, h: imageH, sharp, frost };
		}
		catch (e) {
			console.log('>>> Error => _buildDuotoneCoverBg failed!', e);
			return null;
		}
	}

	/**
	 * Samples perceptual luminance (BT.601 luma, 0..1) of a rectangle inside a GdiBitmap.
	 * Downscales to a tiny 24x16 grid (<0.2 ms) so it is safe to run on track change / card build.
	 * @param {GdiBitmap} img - The bitmap to sample.
	 * @param {number} rx - Source rect X.
	 * @param {number} ry - Source rect Y.
	 * @param {number} rw - Source rect width.
	 * @param {number} rh - Source rect height.
	 * @returns {{mean: number, p15: number, p85: number}|null} Luma statistics, or null on failure.
	 */
	sampleRegionLuma(img, rx, ry, rw, rh) {
		if (!img || rw < 1 || rh < 1) return null;
		const sx = Clamp(Math.floor(rx), 0, Math.max(0, img.Width - 1));
		const sy = Clamp(Math.floor(ry), 0, Math.max(0, img.Height - 1));
		const sw = Clamp(Math.ceil(rw), 1, img.Width - sx);
		const sh = Clamp(Math.ceil(rh), 1, img.Height - sy);
		const dw = 24;
		const dh = 16;
		const tmp = gdi.CreateImage(dw, dh);
		if (!tmp) return null;
		try {
			const g = tmp.GetGraphics();
			g.SetInterpolationMode(InterpolationMode.Bilinear);
			g.DrawImage(img, 0, 0, dw, dh, sx, sy, sw, sh);
			tmp.ReleaseGraphics(g);
			const data = tmp.GetPixelData('rgba32');
			if (typeof tmp.Dispose === 'function') tmp.Dispose();
			if (!data || data.length < dw * dh * 4) return null;
			const count = dw * dh;
			const lumas = new Float32Array(count);
			const stride = Math.floor(data.length / dh);
			let sum = 0;
			let idx = 0;
			for (let y = 0; y < dh; y++) {
				const row = y * stride;
				for (let x = 0; x < dw; x++) {
					const o = row + x * 4;
					const l = (0.299 * data[o] + 0.587 * data[o + 1] + 0.114 * data[o + 2]) / 255;
					lumas[idx++] = l;
					sum += l;
				}
			}
			lumas.sort();
			return {
				mean: sum / count,
				p15: lumas[Math.floor(count * 0.15)],
				p85: lumas[Math.min(count - 1, Math.floor(count * 0.85))]
			};
		} catch (e) {
			if (typeof tmp.Dispose === 'function') tmp.Dispose();
			return null;
		}
	}

	/**
	 * Gets a small copy of the osu!-style background with the frost layer drawn in. The sharp bitmap does not contain
	 * the frost, and its veil can be dark where the cover is bright, so text colors must be picked from both together.
	 * @param {GdiBitmap} bgImg - The sharp full-window osu! background image.
	 * @returns {GdiBitmap} The small copy, or the same image when it has no frost layer.
	 * @private
	 */
	_getCoverBgSample(bgImg) {
		const parts = this.coverBgParts;
		if (!parts || parts.sharp !== bgImg || !parts.frostLayer || !parts.frostAlpha) return bgImg;
		if (!parts.sample) {
			const w = parts.frostLayer.Width;
			const h = parts.frostLayer.Height;
			const sample = gdi.CreateImage(w, h);
			const g = sample.GetGraphics();
			g.SetInterpolationMode(InterpolationMode.Bilinear);
			g.DrawImage(bgImg, 0, 0, w, h, 0, 0, bgImg.Width, bgImg.Height);
			g.DrawImage(parts.frostLayer, 0, 0, w, h, 0, 0, w, h, 0, parts.frostAlpha);
			sample.ReleaseGraphics(g);
			parts.sample = sample;
		}
		return parts.sample;
	}

	/**
	 * Returns BT.601 perceptual luma (0..1) of a packed RGB/ARGB color.
	 * @param {number} col - Color value.
	 * @returns {number} Luma in 0..1.
	 */
	colorLuma(col) {
		return (0.299 * GetRed(col) + 0.587 * GetGreen(col) + 0.114 * GetBlue(col)) / 255;
	}

	/**
	 * Adapts the text and icon colors in osu! mode directly against the actual composed background pixels
	 * behind them, so text never vanishes on bright covers whose extracted theme accent happens to be dark or mid-toned.
	 *
	 * Despite its name this is not only about the bars. Each area samples its own part of the background:
	 * - Top menu bar: grCol.menuText*
	 * - Lower bar: grCol.lowerBar*, grCol.transportIcon*, `this.osuLowerBar` (text cushions, see drawLowerBar())
	 * - Waveform: grCol.waveformBarFillFront, `this.osuWaveform`
	 * - Details: grCol.detailsText, grCol.timeline*, grCol.lightBgDetails
	 * - Biography: bio.ui.col.*
	 * - Library: lib.ui.col.* (while it is shown; uses the same sample as Biography)
	 *
	 * Also rebuilds the cached grid logos, Biography stub images and buttons when their colors have changed.
	 * @param {GdiBitmap} bgImg - The composed full-window osu! background image.
	 */
	adaptOsuBarColors(bgImg) {
		if (!bgImg || !grSet.styleCoverBgOsu) return;
		bgImg = this._getCoverBgSample(bgImg);
		const w = bgImg.Width;
		const h = bgImg.Height;
		if (w < 4 || h < 4) return;

		const prevMenuText = grCol.menuTextNormal;
		const prevTransport = grCol.transportIconNormal;

		const pickDarkForZone = (stats, currentCol) => {
			if (!stats) return null;
			if (stats.mean >= 0.54) return true;
			if (stats.mean <= 0.44) return false;
			// * Mid-tone zone: keep current polarity only if contrast is already comfortable; otherwise pick stronger side
			const curL = currentCol !== undefined ? this.colorLuma(currentCol) : 0.5;
			if (Math.abs(curL - stats.mean) >= 0.36) return null;
			return stats.mean >= 0.49;
		};

		const sy = grm.ui.wh > 0 ? h / grm.ui.wh : 1;
		const topH = Math.max(8, Math.round((grm.ui.topMenuHeight || 40) * sy));
		const topStats = this.sampleRegionLuma(bgImg, 0, 0, w, topH);
		const topDark = topStats ? topStats.mean >= 0.52 : pickDarkForZone(topStats, grCol.menuTextNormal);
		if (topDark === true) {
			grCol.menuTextNormal = RGB(20, 20, 20);
			grCol.menuTextHovered = RGB(0, 0, 0);
			grCol.menuTextDown = RGB(0, 0, 0);
		} else if (topDark === false) {
			grCol.menuTextNormal = RGB(246, 246, 246);
			grCol.menuTextHovered = RGB(255, 255, 255);
			grCol.menuTextDown = RGB(255, 255, 255);
		}

		// * Lower bar: sample center (transport icons + waveform), left (Now Playing text), and right (time) independently
		const botH = Math.max(16, Math.round((grm.ui.lowerBarHeight || 120) * sy));
		const botY = Math.max(0, h - botH);
		const textZoneH = Math.max(12, Math.round(botH * 0.62));
		const botStats = this.sampleRegionLuma(bgImg, 0, botY, w, botH);
		const botDark = pickDarkForZone(botStats, grCol.lowerBarArtist);

		const makeZoneInk = (rx, rw, fallbackDark) => {
			const st = this.sampleRegionLuma(bgImg, rx, botY, rw, textZoneH);
			const isDarkInk = st ? (st.mean >= 0.50) : !!fallbackDark;
			const spread = st ? Math.max(0, st.p85 - st.p15) : 0;
			const clash = st ? (isDarkInk ? st.p15 < 0.58 : st.p85 > 0.42) : false;
			const tightOutline = spread > 0.24 || clash;
			const cushionAlpha = tightOutline ? Clamp(Math.round(135 + spread * 140), 140, 210) : 95;
			return {
				primary: isDarkInk ? RGB(18, 18, 18) : RGB(252, 252, 252),
				secondary: isDarkInk ? RGB(34, 34, 34) : RGB(230, 230, 230),
				cushion: isDarkInk ? RGBA(255, 255, 255, cushionAlpha) : RGBA(0, 0, 0, cushionAlpha),
				tightOutline
			};
		};
		this.osuLowerBar = {
			left: makeZoneInk(0, Math.max(40, Math.round(w * 0.44)), botDark),
			right: makeZoneInk(Math.round(w * 0.66), Math.max(40, w - Math.round(w * 0.66)), botDark)
		};

		grCol.lowerBarArtist = this.osuLowerBar.left.primary;
		grCol.lowerBarTitle = this.osuLowerBar.left.secondary;
		grCol.lowerBarTime = this.osuLowerBar.right.primary;
		grCol.lowerBarLength = this.osuLowerBar.right.secondary;

		if (botDark === true) {
			grCol.transportIconNormal = RGB(24, 24, 24);
			grCol.transportIconHovered = RGB(0, 0, 0);
		} else if (botDark === false) {
			grCol.transportIconNormal = RGB(244, 244, 244);
			grCol.transportIconHovered = RGB(255, 255, 255);
		}

		// * Waveform strip: sample the exact bottom waveform band independently so pills never blend into mid/dark covers
		const waveH = Math.max(10, Math.round((grm.ui.seekbarHeight || SCALE(38)) * sy));
		const waveY = Math.max(0, h - waveH - Math.round(SCALE(28) * sy));
		const waveStats = this.sampleRegionLuma(bgImg, 0, waveY, w, waveH);
		const waveDarkInk = waveStats ? (waveStats.mean >= 0.52) : (botDark === true);
		const accent = grm.button && grm.button._getCoverAccentColor ? grm.button._getCoverAccentColor() : grCol.primary;
		if (waveDarkInk) {
			let wf = accent !== undefined ? ShadeColor(accent, 74) : RGB(24, 24, 24);
			if (this.colorLuma(wf) > 0.22) wf = RGB(22, 22, 22);
			grCol.waveformBarFillFront = wf;
			this.osuWaveform = { darkInk: true, shadow: RGBA(255, 255, 255, 130) };
		} else {
			let wf = accent !== undefined ? TintColor(accent, 82) : RGB(246, 246, 246);
			if (this.colorLuma(wf) < 0.86) wf = RGB(246, 246, 246);
			grCol.waveformBarFillFront = wf;
			this.osuWaveform = { darkInk: false, shadow: RGBA(0, 0, 0, 160) };
		}

		// * Details & Biography panel typography: adapt directly against the actual mid-region osu! backdrop pixels
		const midY = topH;
		const midH = Math.max(16, botY - topH);
		const detStats = this.sampleRegionLuma(bgImg, 0, midY, Math.max(40, Math.round(w * 0.46)), midH);
		const detDarkInk = detStats ? (detStats.mean >= 0.50) : (botDark === true);
		const prevLightBgDetails = grCol.lightBgDetails;
		grCol.lightBgDetails = detDarkInk;
		if (detDarkInk) {
			grCol.detailsText = RGB(20, 20, 20);
			grCol.timelineAdded = RGBA(0, 0, 0, 42);
			grCol.timelinePlayed = RGBA(0, 0, 0, 148);
			grCol.timelineUnplayed = RGBA(0, 0, 0, 70);
			if (grm.details) grm.details.timelinePlayCol = RGBA(255, 255, 255, 215);
		} else {
			grCol.detailsText = RGB(246, 246, 246);
			grCol.timelineAdded = RGBA(255, 255, 255, 48);
			grCol.timelinePlayed = RGBA(255, 255, 255, 178);
			grCol.timelineUnplayed = RGBA(255, 255, 255, 86);
			if (grm.details) grm.details.timelinePlayCol = RGBA(0, 0, 0, 200);
		}
		if (prevLightBgDetails !== grCol.lightBgDetails && grm.details && typeof grm.details.updateGridLogos === 'function') {
			try { grm.details.updateGridLogos(); } catch (e) {}
		}

		const bioStats = this.sampleRegionLuma(bgImg, Math.round(w * 0.46), midY, Math.max(40, w - Math.round(w * 0.46)), midH);
		const bioDarkInk = bioStats ? (bioStats.mean >= 0.50) : detDarkInk;
		if (typeof bio !== 'undefined' && bio && bio.ui && bio.ui.col) {
			if (bioDarkInk) {
				let hl = accent !== undefined ? ShadeColor(accent, 68) : RGB(14, 14, 14);
				if (this.colorLuma(hl) > 0.24) hl = RGB(14, 14, 14);
				bio.ui.col.text = RGB(22, 22, 22);
				bio.ui.col.summary = RGB(36, 36, 36);
				bio.ui.col.headingText = RGB(16, 16, 16);
				bio.ui.col.headBtn = RGB(22, 22, 22);
				bio.ui.col.source = RGB(32, 32, 32);
				bio.ui.col.accent = hl;
				bio.ui.col.bottomLine = RGBA(0, 0, 0, 56);
				bio.ui.col.centerLine = RGBA(0, 0, 0, 56);
				bio.ui.col.sectionLine = RGBA(0, 0, 0, 48);
				bio.ui.col.lyricsNormal = RGBA(26, 26, 26, 205);
				bio.ui.col.lyricsHighlight = hl;
				bio.ui.col.lyricsShadow = RGBA(255, 255, 255, 175);
				bio.ui.col.noPhotoStubText = RGBA(24, 24, 24, 115);
			} else {
				let hl = accent !== undefined ? TintColor(accent, 78) : RGB(255, 255, 255);
				if (this.colorLuma(hl) < 0.78) hl = RGB(255, 255, 255);
				bio.ui.col.text = RGB(242, 242, 242);
				bio.ui.col.summary = RGB(224, 224, 224);
				bio.ui.col.headingText = RGB(250, 250, 250);
				bio.ui.col.headBtn = RGB(242, 242, 242);
				bio.ui.col.source = RGB(230, 230, 230);
				bio.ui.col.accent = hl;
				bio.ui.col.bottomLine = RGBA(255, 255, 255, 68);
				bio.ui.col.centerLine = RGBA(255, 255, 255, 68);
				bio.ui.col.sectionLine = RGBA(255, 255, 255, 56);
				bio.ui.col.lyricsNormal = RGBA(238, 238, 238, 200);
				bio.ui.col.lyricsHighlight = hl;
				bio.ui.col.lyricsShadow = RGBA(0, 0, 0, 195);
				bio.ui.col.noPhotoStubText = RGBA(255, 255, 255, 125);
			}
			if (this._lastBioDarkInk !== bioDarkInk) {
				this._lastBioDarkInk = bioDarkInk;
				if (bio.img && typeof bio.img.createImages === 'function') {
					try { bio.img.createImages(); } catch (e) {}
				}
			}
		}

		if (typeof lib !== 'undefined' && lib && lib.ui && lib.ui.col && grm.ui.displayLibrary) {
			if (bioDarkInk) {
				lib.ui.col.text = RGB(22, 22, 22);
				lib.ui.col.txt = lib.ui.col.text;
				lib.ui.col.text_h = RGB(0, 0, 0);
				lib.ui.col.txt_h = lib.ui.col.text_h;
				lib.ui.col.txt_box = RGB(45, 45, 45);
				lib.ui.col.count = lib.ui.col.text;
				lib.ui.col.search = lib.ui.col.txt_box;
				lib.ui.col.line = RGBA(0, 0, 0, 56);
				lib.ui.col.s_line = lib.ui.col.line;
			} else {
				lib.ui.col.text = RGB(242, 242, 242);
				lib.ui.col.txt = lib.ui.col.text;
				lib.ui.col.text_h = RGB(255, 255, 255);
				lib.ui.col.txt_h = lib.ui.col.text_h;
				lib.ui.col.txt_box = RGB(215, 215, 215);
				lib.ui.col.count = lib.ui.col.text;
				lib.ui.col.search = lib.ui.col.txt_box;
				lib.ui.col.line = RGBA(255, 255, 255, 68);
				lib.ui.col.s_line = lib.ui.col.line;
			}
		}

		// * Keep cached top menu & transport button bitmaps in sync whenever bar polarity flips
		if (!this._inAdaptButtons &&
			(grCol.menuTextNormal !== prevMenuText || grCol.transportIconNormal !== prevTransport) &&
			grm.ui.ww > 0 && grm.ui.wh > 0 && grm.button && grm.button.btn && Object.keys(grm.button.btn).length) {
			this._inAdaptButtons = true;
			try {
				grm.button.createButtons(grm.ui.ww, grm.ui.wh, true, false);
				grm.button.initButtonState();
			} finally {
				this._inAdaptButtons = false;
			}
		}
	}

	/**
	 * Gets the veil color for the osu!-style background: a soft pastel of the cover's accent instead of the theme's grey,
	 * light on bright covers / light themes and deep on dark covers / dark themes so text stays readable.
	 * @param {GdiBitmap} [srcImage] - Optional source cover to measure actual cover brightness.
	 * @param {number} [sx] - Optional crop X.
	 * @param {number} [sy] - Optional crop Y.
	 * @param {number} [sw] - Optional crop width.
	 * @param {number} [sh] - Optional crop height.
	 * @returns {number} The veil color.
	 */
	getCoverVeilColor(srcImage = null, sx = 0, sy = 0, sw = 0, sh = 0) {
		let accent = grCol.bg;
		try {
			if (grm.button && grm.button._getCoverAccentColor) accent = grm.button._getCoverAccentColor();
		} catch (e) { accent = grCol.bg; }
		// * On bright covers, use a clean light pastel veil instead of muddying a white cover with a translucent dark grey veil
		if (srcImage && sw > 0 && sh > 0) {
			const stats = this.sampleRegionLuma(srcImage, sx, sy, sw, sh);
			if (stats) {
				return stats.mean >= 0.56 ? TintColor(accent, 76) : ShadeColor(accent, 74);
			}
		}
		// * Decide by the text color drawn on top, not by the theme background: dark text needs a light veil and vice versa
		const textLum = Color.LUM(grCol.lowerBarArtist !== undefined ? grCol.lowerBarArtist : grCol.bg);
		return textLum < 0.25 ? TintColor(accent, 72) : ShadeColor(accent, 74);
	}

	/**
	 * Gets a backing color that keeps the given text readable: a light tint of the base for dark text,
	 * a deep shade of it for light text. Used by the osu!-style cards and capsules.
	 * @param {number} textColor - The text color drawn on top.
	 * @param {number} baseColor - The hue to tint or shade.
	 * @returns {number} The backing color.
	 */
	veilForText(textColor, baseColor) {
		return Color.LUM(textColor) < 0.25 ? TintColor(baseColor, 72) : ShadeColor(baseColor, 74);
	}

	/**
	 * Whether the text has enough contrast against the background (luminance difference).
	 * @param {number} textColor - The text color.
	 * @param {number} bgColor - The background color.
	 * @returns {boolean}
	 */
	hasTextContrast(textColor, bgColor) {
		return Math.abs(Color.LUM(textColor) - Color.LUM(bgColor)) > 0.3;
	}

	/**
	 * Composes the osu!-style background: keeps a single full-window sharp bitmap and stores only the small
	 * quarter/half-res masked frost layer on `this.coverBgParts`, avoiding a duplicate full-window bitmap & VRAM texture.
	 * @param {{top: number, lower: number, panelX: number, panel: boolean}} layout - The text areas.
	 * @returns {GdiBitmap|null} The base full-window sharp image (the same bitmap as `this.coverBgParts.sharp`).
	 */
	composeCoverBg(layout) {
		const parts = this.coverBgParts;
		if (!parts) return null;
		this.coverBgRev = (this.coverBgRev || 0) + 1;
		const { w, h, sharp, frost } = parts;
		const { lower, panelX, panel } = layout;

		parts.frostLayer = null;
		parts.frostAlpha = 0;
		if (parts.flat && typeof parts.flat.Dispose === 'function') parts.flat.Dispose();
		parts.flat = null;
		if (parts.sample && typeof parts.sample.Dispose === 'function') parts.sample.Dispose();
		parts.sample = null;

		if (grSet.styleCoverBgOsuFrost > 0 && frost) {
			const frostRatio = Clamp(grSet.styleCoverBgOsuFrost / 225, 0, 1);
			// * Mask the blurred frost layer at its own low resolution (~4-16x less RAM & VRAM than a full-window copy)
			const fw = frost.Width;
			const fh = frost.Height;
			const sx = fw / w;
			const sy = fh / h;

			const layer = gdi.CreateImage(fw, fh);
			let g = layer.GetGraphics();
			g.DrawImage(frost, 0, 0, fw, fh, 0, 0, fw, fh);
			layer.ReleaseGraphics(g);

			// * Mask: white hides, black shows. Scale vertical reach & blend opacity with frost strength so
			// * "Thin" / "Very thin" / "Thinnest" stay genuinely light and compact behind the controls/waveform.
			const mask = gdi.CreateImage(fw, fh);
			g = mask.GetGraphics();
			g.FillSolidRect(0, 0, fw, fh, 0xffffffff);
			const black = 0xff000000;
			const rampV = Math.max(2, Math.round(SCALE(Math.round(20 + 56 * frostRatio)) * sy));
			const rampH = Math.max(2, Math.round(SCALE(220) * sx));
			const lowerH = Math.min(lower, SCALE(Math.round(62 + 54 * frostRatio)));
			const lowerF = Math.max(0, Math.round(lowerH * sy));
			const panelXF = Math.round(panelX * sx);
			// * Lower bar fades up using exact integer smoothstep rows (avoids GDI+ FillGradRect 1px wraparound seam)
			if (lowerF > 0) g.FillSolidRect(0, fh - lowerF, fw, lowerF, black);
			const rampTop = Math.max(0, fh - lowerF - rampV);
			const rampRows = (fh - lowerF) - rampTop;
			for (let k = 0; k < rampRows; k++) {
				const t = k / rampRows;
				const s = t * t * (3 - 2 * t);
				const a = Math.round(255 * s);
				if (a > 0) g.FillSolidRect(0, rampTop + k, fw, 1, RGBA(0, 0, 0, a));
			}
			// * Active panel, fading in from the left
			if (panel) {
				if (panelXF > 0) {
					const pxStart = Math.max(0, panelXF - rampH);
					const pxCols = panelXF - pxStart;
					for (let k = 0; k < pxCols; k++) {
						const t = k / pxCols;
						const s = t * t * (3 - 2 * t);
						const a = Math.round(255 * s);
						if (a > 0) g.FillSolidRect(pxStart + k, 0, 1, fh, RGBA(0, 0, 0, a));
					}
				}
				g.FillSolidRect(panelXF, 0, fw - panelXF, fh, black);
			}
			mask.ReleaseGraphics(g);
			layer.ApplyMask(mask);

			parts.frostLayer = layer;
			parts.frostAlpha = Clamp(Math.round(45 + 210 * frostRatio), 0, 255);

			// * GDI+ needs ~45 ms to upscale the frost layer over a 2880x1620 window, on every full repaint.
			// * Draw it once into a window-size copy instead. Direct2D does this on the GPU and saves the memory.
			if (!D2D && parts.frostAlpha > 0) {
				parts.flat = gdi.CreateImage(w, h);
				g = parts.flat.GetGraphics();
				g.DrawImage(sharp, 0, 0, w, h, 0, 0, sharp.Width, sharp.Height);
				g.SetInterpolationMode(InterpolationMode.HighQualityBilinear);
				g.DrawImage(layer, -2, -2, w + 4, h + 4, 0, 0, fw, fh, 0, parts.frostAlpha);
				parts.flat.ReleaseGraphics(g);
			}
		}

		return sharp;
	}

	/**
	 * Formats the image with alpha and adaptive blur.
	 * Uses progressive downscale-blur-upscale for expensive high-res operations.
	 * @param {GdiBitmap} image - The source album art image.
	 * @param {number} imageW - The target width (panel width).
	 * @param {number} imageH - The target height (panel height).
	 * @param {number} imageLuminance - The image luminance (0-1).
	 * @param {number} [imageSaturation] - The optional image saturation (0-100).
	 * @returns {GdiBitmap|null} The processed image or null on error.
	 * @private
	 */
	_formatStyleBlendImage(image, imageW, imageH, imageLuminance, imageSaturation = null) {
		if (!image || !imageW || !imageH) return image;
		if (grSet.styleCoverBgOsu && grSet.layout === 'default') return this._formatCoverBgImage(image, imageW, imageH); // * osu! mode uses its own cover background

		let tempImg;
		const currentBgLuminance = Color.LUM(grCol.bg);

		const alpha = this.getStyleBlendImageAlpha(imageLuminance, currentBgLuminance, imageSaturation);
		const blur = this.getStyleBlendImageBlur(imageLuminance, currentBgLuminance, alpha, imageSaturation);

		try {
			// * LOW-RES BLUR * //
			// A heavy blur (radius 100-220) removes all fine detail, so the image is drawn
			// directly at reduced resolution, blurred there with a proportionally smaller radius,
			// then upscaled. Visually equivalent, but StackBlur work drops by ~1/scaleFactor^2.
			const scaleFactor = blur >= 40 ? 0.25 : 0.5;
			const scaledW = Math.max(1, Math.round(imageW * scaleFactor));
			const scaledH = Math.max(1, Math.round(imageH * scaleFactor));
			const scaledBlur = Math.max(1, Math.round(blur * scaleFactor));

			const profile = grm.debug.showDebugTiming || grCfg.settings.showDebugPerformanceOverlay;

			grm.debug.setDebugProfile(profile, 'create', 'blend -> downscale');
			const smallImg = gdi.CreateImage(scaledW, scaledH);
			const g = smallImg.GetGraphics();
			g.DrawImage(image, 0, 0, scaledW, scaledH, 0, 0, image.Width, image.Height, 0, alpha);
			smallImg.ReleaseGraphics(g);
			grm.debug.setDebugProfile(false, 'print', 'blend -> downscale');

			grm.debug.setDebugProfile(profile, 'create', 'blend -> blur');
			smallImg.StackBlur(scaledBlur);
			grm.debug.setDebugProfile(false, 'print', 'blend -> blur');

			grm.debug.setDebugProfile(profile, 'create', 'blend -> upscale');
			// Resize() measured ~159 ms at 2000x1124; a plain DrawImage with low-quality (bilinear)
			// interpolation is much cheaper and indistinguishable on an already heavily blurred image.
			// Drawn slightly oversized to hide GDI+'s half-pixel fade along the edges.
			tempImg = gdi.CreateImage(imageW, imageH);
			const ug = tempImg.GetGraphics();
			ug.SetInterpolationMode(InterpolationMode.LowQuality);
			ug.DrawImage(smallImg, -2, -2, imageW + 4, imageH + 4, 0, 0, scaledW, scaledH);
			tempImg.ReleaseGraphics(ug);
			if (smallImg && typeof smallImg.Dispose === 'function') smallImg.Dispose();
			grm.debug.setDebugProfile(false, 'print', 'blend -> upscale');

			if (grCfg.settings.showDebugThemeLog) {
				console.log(`_formatStyleBlendImage => Low-res blur: ${blur}px ${Unicode.RightArrow} scale ${scaleFactor} ${Unicode.RightArrow} blur ${scaledBlur}px ${Unicode.RightArrow} upscale`);
			}
		}
		catch (e) {
			console.log('\n>>> Error => _formatStyleBlendImage failed!\n');
			return null;
		}

		if (grCfg.settings.showDebugThemeLog) {
			const satInfo = imageSaturation !== null ? `, sat=${imageSaturation.toFixed(1)}` : '';
			console.log(`_formatStyleBlendImage => Intelligent blend: bg=${currentBgLuminance.toFixed(3)}, img=${imageLuminance.toFixed(3)}${satInfo}, alpha=${alpha}, blur=${blur}`);
		}

		return tempImg;
	}
	// #endregion

	// * PUBLIC METHODS - STYLE BLENDING * //
	// #region PUBLIC METHODS - STYLE BLENDING
	/**
	 * Calculates perceptually optimal alpha for blended images.
	 *
	 * DESIGN:
	 * - Uses Stevens' Power Law (x^0.42) for perceptual contrast
	 *   (empirically tuned between cube root and square root for smooth transitions)
	 * - Sigmoid smoothing for organic zone transitions
	 * - Inverse relationship: high contrast = lower alpha
	 * - Coordinated with blur for visual harmony
	 * - Saturation compensation (saturated images "pop" more at lower alpha)
	 *
	 * @param {number} imgLuminance - The image luminance (0.0-1.0).
	 * @param {number} [bgLuminance] - The background luminance (0.0-1.0).
	 * @param {number} [imgSaturation] - The optional image saturation (0-100) for compensation.
	 * @returns {number} The optimal alpha value (0-255).
	 */
	getStyleBlendImageAlpha(imgLuminance, bgLuminance = null, imgSaturation = null) {
		if (bgLuminance === null) {
			bgLuminance = Color.LUM(grCol.bg);
		}

		let saturationModifier = 1.0;
		const contrast = Math.abs(bgLuminance - imgLuminance);
		const imageBrighter = imgLuminance > bgLuminance;
		const baseAlpha = this._calculateContrastAdaptiveAlpha(bgLuminance, imgLuminance, contrast, imageBrighter);

		// High saturation: reduce alpha (saturated colors "pop" more)
		if (imgSaturation && imgSaturation > 50) {
			const satIntensity = Sigmoid(imgSaturation, 0.08, 60);
			const baseReduction = 0.10;
			const lumContext = imgLuminance < 0.2 ? 0.6 : 1.0; // Extra reduction for dark saturated images
			saturationModifier = 1.0 - (baseReduction * satIntensity * lumContext);
		}
		// Low saturation: boost alpha (desaturated images need more presence)
		if (imgSaturation && imgSaturation < 25) {
			const lowSatBoost = Sigmoid(20 - imgSaturation, 15, 10);
			saturationModifier += 0.10 * lowSatBoost;
		}

		if (bgLuminance > LUM.Y90) {
			const maxAlpha =
				imgLuminance < LUM.Y10 ? 15 :
				imgLuminance < LUM.Y19 ? 30 :
				imgLuminance < LUM.Y26 ? 50 :
				imgLuminance < LUM.Y40 ? 70 : 80;

			const adjusted = Math.round(baseAlpha * saturationModifier);
			return Math.max(15, Math.min(maxAlpha, adjusted));
		}

		if (bgLuminance < LUM.Y1_8) {
			const maxAlpha = imgLuminance > LUM.Y95 ? 30 : imgLuminance > LUM.Y67 ? 100 : 80;
			const adjusted = Math.round(baseAlpha * saturationModifier);
			return Math.max(15, Math.min(maxAlpha, adjusted));
		}

		const themeModifiers = {
			white:    0.7,
			black:    0.5,
			reborn:   1.0,
			random:   1.0,
			cream:    0.75,
			blue:     0.85,
			darkblue: 0.8,
			red:      0.7,
			nblue:    0.75,
			ngreen:   0.75,
			nred:     0.75,
			ngold:    0.75,
			default:  0.8
		};

		const themeModifier = themeModifiers[grSet.theme] || themeModifiers.default;
		const themeAlpha = baseAlpha * saturationModifier * themeModifier;

		return Math.round(Math.max(15, Math.min(240, themeAlpha)));
	}

	/**
	 * Calculates perceptually optimal blur coordinated with alpha.
	 *
	 * DESIGN:
	 * - High contrast = higher blur (soften jarring transitions)
	 * - Low contrast = lower blur (preserve detail)
	 * - Coordinated with alpha for visual harmony
	 * - Resolution-aware caps to maintain performance
	 * - Saturation-aware reduction to preserve color vibrancy
	 *
	 * @param {number} imgLuminance - The image luminance (0.0-1.0).
	 * @param {number} [bgLuminance] - The background luminance (0.0-1.0).
	 * @param {number} [calculatedAlpha] - The optional precalculated alpha for coordination.
	 * @param {number} [imgSaturation] - The optional image saturation (0-100).
	 * @returns {number} The blur radius in pixels (100-200).
	 */
	getStyleBlendImageBlur(imgLuminance, bgLuminance = null, calculatedAlpha = null, imgSaturation = null) {
		if (bgLuminance === null) {
			bgLuminance = Color.LUM(grCol.bg);
		}

		if (calculatedAlpha === null) {
			calculatedAlpha = this.getStyleBlendImageAlpha(imgLuminance, bgLuminance, imgSaturation);
		}

		const contrast = Math.abs(bgLuminance - imgLuminance);
		const baseBlur = this._calculatePerceptualBlur(bgLuminance, imgLuminance, contrast, calculatedAlpha, imgSaturation);

		if (bgLuminance > LUM.Y90) {
			return Math.round(Math.max(100, Math.min(120, baseBlur * 0.45)));
		}

		if (bgLuminance < LUM.Y1_8) {
			return Math.round(Math.max(100, Math.min(180, baseBlur * 0.65)));
		}

		const themeBlurModifiers = {
			white:   0.5,
			black:   0.65,
			reborn:  1.0,
			random:  1.0,
			cream:   0.8,
			default: 1.0
		};

		const themeMod = themeBlurModifiers[grSet.theme] || themeBlurModifiers.default;
		const finalBlur = baseBlur * themeMod;

		return Math.round(Math.max(100, Math.min(220, finalBlur)));
	}

	/**
	 * Sets the style blend images for the album art based on current theme settings.
	 * Calculates optimal alpha and blur values, then creates the processed blend image.
	 * Only runs when grSet.styleBlend, grSet.styleBlend2, or blend progress bar is enabled.
	 * @param {GdiBitmap} [image] - The album art image to analyze.
	 * @param {Array} [cache] - The cache array for album art color extraction to avoid repeated GetColourSchemeJSON calls.
	 */
	setStyleBlend(image = grm.ui.albumArt, cache = grm.ui.cachedAlbumArtColors) {
		if (!image || (!grSet.styleBlend && !grSet.styleBlend2 && grSet.styleProgressBarFill !== 'blend')) {
			return;
		}

		grm.debug.setDebugProfile(grm.debug.showDebugTiming || grCfg.settings.showDebugPerformanceOverlay, 'create', 'setStyleBlend');

		grm.debug.setDebugProfile(grm.debug.showDebugTiming || grCfg.settings.showDebugPerformanceOverlay, 'create', 'blend -> saturation');
		grCol.imgSaturation = CalcImgSaturation(image, cache);
		grm.debug.setDebugProfile(false, 'print', 'blend -> saturation');
		const prevBlended = grCol.imgBlended;
		grCol.imgBlended = this._formatStyleBlendImage(image, grm.ui.ww, grm.ui.wh, grCol.imgLuminance, grCol.imgSaturation);
		if (prevBlended && prevBlended !== grCol.imgBlended && prevBlended !== image && typeof prevBlended.Dispose === 'function') {
			prevBlended.Dispose();
		}

		grm.debug.setDebugProfile(false, 'print', 'setStyleBlend');
	}
	// #endregion

	// * PUBLIC METHODS - STYLE GRADIENT * //
	// #region PUBLIC METHODS - STYLE GRADIENT
	/**
	 * Calculates perceptually-weighted gradient impact with top/bottom bar bias.
	 * Top bar (menu text) weighted more heavily than bottom bar (transport icons).
	 * @param {number} bgLuminance - The background luminance (0-1).
	 * @param {number} gradientLuminance - The gradient color luminance (0-1).
	 * @returns {number} The perceptually-weighted gradient weight (0.0-1.0).
	 */
	getStyleGradientWeight(bgLuminance, gradientLuminance) {
		// * IMPORTANCE-WEIGHTED AREA COVERAGE * //
		const totalHeight = grm.ui.wh;
		const topBarHeight = grm.ui.topMenuHeight;
		const bottomBarHeight = grm.ui.lowerBarHeight;

		// Top bar = critical text (full weight)
		// Bottom bar = icons/buttons (reduced weight)
		const topBarImportance = 1.0;
		const bottomBarImportance = 0.65;
		const weightedBarHeight = (topBarHeight * topBarImportance) + (bottomBarHeight * bottomBarImportance);
		const geometricCoverage = weightedBarHeight / totalHeight;

		// * CONTRAST-ADAPTIVE BAR INTENSITY * //
		// Base: styleGradient=100% at bars, styleGradient2=50% at bars
		// BUT: High contrast overrides intensity penalty
		const contrast = Math.abs(bgLuminance - gradientLuminance);
		const perceptualContrast = contrast ** 0.42; // Stevens' Power Law

		const baseIntensity = grSet.styleGradient ? 1.0 : 0.5;

		// When contrast is high, even 50% gradient has strong visual impact
		// Boost Gradient 2 intensity based on contrast
		const contrastBoost = grSet.styleGradient ? 0 : (0.6 * Sigmoid(contrast, 10, 0.25));
		const barIntensity = Math.min(1.0, baseIntensity + contrastBoost);

		// High contrast = gradient is very visible
		const contrastFactor = 0.5 + (0.8 * perceptualContrast);

		// * ATTENTION WEIGHTING * //
		const baseAttention = 2.5;
		const topBias = 1.0 + (0.15 * (topBarHeight / (topBarHeight + bottomBarHeight)));
		const attentionMultiplier = baseAttention * topBias;

		// * LUMINANCE ZONE ADJUSTMENT * //
		let zoneModifier = 1.0;

		if (bgLuminance < 0.18) {
			// Dark backgrounds
			zoneModifier = gradientLuminance > bgLuminance ? 1.25 + (0.3 * Sigmoid(contrast, 8, 0.2)) : 0.85;
		}
		else if (bgLuminance > 0.45) {
			// Light backgrounds - CRITICAL ZONE for failures
			if (gradientLuminance < bgLuminance) {
				// Darker gradient on light bg: VERY noticeable
				const intensity = Sigmoid(contrast, 8, 0.25);
				zoneModifier = 1.15 + (0.35 * intensity);
			} else {
				// Light on light: subtle
				zoneModifier = 0.90;
			}
		}

		// * SIMILARITY REDUCTION * //
		const similarityFactor = contrast < 0.05 ? 0.3 + (0.7 * (contrast / 0.05)) : 1.0;

		// * POLARITY BOUNDARY PROTECTION * //
		// Near APCA polarity switch, be conservative
		const avgLuminance = bgLuminance + (gradientLuminance - bgLuminance) * 0.5;
		const distFromBoundary = Math.abs(avgLuminance - 0.18);
		const boundaryFactor = Sigmoid(distFromBoundary, 12, 0.08, 0.92, 1.0);

		// * FINAL CALCULATION * //
		const baseWeight = geometricCoverage * attentionMultiplier;
		const finalWeight = baseWeight * barIntensity * contrastFactor * zoneModifier * similarityFactor * boundaryFactor;

		const maxWeight = 0.65;
		const result = Math.max(0.05, Math.min(maxWeight, finalWeight));

		if (grCfg.settings.showDebugThemeLog) {
			console.log(`getStyleGradientWeight => Gradient weight calc: top=${topBarHeight}px (x${topBarImportance}), bottom=${bottomBarHeight}px (x${bottomBarImportance}), contrast=${contrast.toFixed(3)}, barIntensity=${barIntensity.toFixed(2)}, final=${result.toFixed(3)}`);
		}

		return result;
	}
	// #endregion

	// * PUBLIC METHODS - STYLE ALTERNATIVE * //
	// #region PUBLIC METHODS - STYLE ALTERNATIVE
	/**
	 * Gets the style Alternative background color.
	 * @param {number} baseBg - The bg color to tint/shade.
	 * @param {boolean} isBgMain - True for the Main panel (grCol.bg), false for other panels.
	 * @returns {number} The style Alternative background color.
	 */
	getAlternativeBg(baseBg, isBgMain) {
		const { THEME, CTHEME } = grAlias;
		const THEME_NEON = ['nblue', 'ngreen', 'nred', 'ngold'].includes(THEME);

		if (isBgMain) {
			return (
				THEME === 'white' ? RGB(255, 255, 255) :
				THEME === 'black' ? TintColorOKLCH(baseBg, 4) :
				THEME === 'reborn' || THEME === 'random' ? TintColorOKLCH(baseBg, 8) :
				THEME === 'blue' ? RGB(20, 120, 205) :
				THEME === 'darkblue' ? RGB(18, 42, 70) :
				THEME === 'red' ? RGB(130, 25, 25) :
				THEME === 'cream' ? RGB(255, 255, 255) :
				THEME_NEON ? RGB(30, 30, 30) :
				CTHEME ? TintColorOKLCH(baseBg, 8) : baseBg
			);
		}

		return (
			THEME === 'white' ? RGB(245, 245, 245) :
			THEME === 'black' ? TintColorOKLCH(baseBg, 6) :
			THEME === 'reborn' || THEME === 'random' ? ShadeColorOKLCH(baseBg, 5) :
			THEME === 'blue' ? RGB(8, 110, 190) :
			THEME === 'darkblue' ? RGB(17, 35, 57) :
			THEME === 'red' ? RGB(106, 18, 18) :
			THEME === 'cream' ? RGB(255, 247, 240) :
			THEME_NEON ? TintColorOKLCH(baseBg, 10) :
			CTHEME ? ShadeColorOKLCH(baseBg, 5) : baseBg
		);
	}

	/**
	 * Any active theme used in Options > Style > Alternative.
	 */
	styleAlternativeColors() {
		const { THEME, CTHEME, BEVEL, TPB } = grAlias;
		const THEME_NEON = ['nblue', 'ngreen', 'nred', 'ngold'].includes(THEME);

		// * PLAYLIST * //
		pl.col.bg = this.getAlternativeBg(pl.col.bg, false);

		pl.col.plman_bg = pl.col.bg;
		pl.col.plman_text_normal = grSet.autoHidePlman ? pl.col.bg : pl.col.plman_text_normal;

		pl.col.header_nowplaying_bg =
			THEME === 'blue' ? RGB(20, 120, 205) :
			THEME === 'darkblue' ? RGB(18, 42, 70) :
			THEME === 'red' ? RGB(130, 25, 25) :
			pl.col.header_nowplaying_bg;

		pl.col.row_nowplaying_bg = pl.col.header_nowplaying_bg;
		pl.col.row_selection_bg = pl.col.row_nowplaying_bg;

		// * LIBRARY * //
		lib.ui.col.bg = pl.col.bg;
		lib.ui.col.nowPlayingBg = pl.col.row_nowplaying_bg;

		// * BIOGRAPHY * //
		bio.ui.col.bg = pl.col.bg;

		// * MAIN * //
		grCol.bg = this.getAlternativeBg(grCol.bg, true);

		grCol.shadow =
			THEME === 'reborn' || THEME === 'random' ? RGBA(0, 0, 0, 25) :
			THEME === 'blue' ? grCol.shadow + RGBA(0, 0, 0, 25) :
			THEME_NEON ? RGBA(0, 0, 0, 255) :
			grCol.shadow + RGBA(0, 0, 0, 10);

		grCol.detailsBg = pl.col.bg;
		grCol.detailsText = pl.col.row_title_normal;

		// * LOWER BAR TRANSPORT BUTTONS * //
		grCol.transportEllipseBg =
			THEME === 'white' ? TintColor(grCol.transportEllipseBg, 100) :
			THEME === 'black' ? TintColor(grCol.transportEllipseBg, 4) :
			THEME === 'reborn' || THEME === 'random' ? TintColor(grCol.transportEllipseBg, 0) :
			THEME === 'blue' ? TintColor(grCol.transportEllipseBg, 6) :
			THEME === 'darkblue' ? TintColor(grCol.transportEllipseBg, 0) :
			THEME === 'red' ? RGB(158, 30, 30) :
			THEME === 'cream' ? pl.col.bg :
			THEME_NEON ? ShadeColor(grCol.transportEllipseBg, 20) :
			ShadeColor(grCol.transportEllipseBg, 10);

		grCol.transportEllipseNormal =
			THEME === 'black' ? ShadeColor(grCol.transportEllipseNormal, 6) :
			THEME === 'red' ? RGB(106, 18, 18) :
			THEME_NEON ? ShadeColor(grCol.transportEllipseNormal, 90) :
			TintColor(grCol.transportEllipseNormal, 6);

		grCol.transportEllipseHovered = TintColor(grCol.transportEllipseHovered, 6);
		grCol.transportEllipseDown = grCol.transportEllipseHovered;

		grCol.transportStyleBg =
			THEME === 'black' ? TintColorOKLCH(grCol.transportStyleBg, 4) :
			THEME === 'blue' ? TintColorOKLCH(grCol.transportStyleBg, 6) :
			THEME === 'darkblue' ? TintColorOKLCH(grCol.transportStyleBg, 0) :
			THEME === 'red' ? TintColorOKLCH(grCol.transportStyleBg, 2) :
			THEME_NEON ? ShadeColorOKLCH(grCol.transportStyleBg, 6) :
			TintColorOKLCH(grCol.transportStyleBg, 6);

		grCol.transportStyleTop =
			THEME === 'black' ? ShadeColorOKLCH(grCol.transportStyleTop, 6) :
			THEME === 'blue' ? ShadeColorOKLCH(grCol.transportStyleTop, 6) :
			THEME === 'darkblue' ? ShadeColorOKLCH(grCol.transportStyleTop, 0) :
			THEME === 'red' ? TintColorOKLCH(grCol.transportStyleTop, TPB === 'emboss' ? 6 : 2) :
			THEME_NEON ? ShadeColorOKLCH(grCol.transportStyleTop, 6) :
			TintColorOKLCH(grCol.transportStyleTop, 6);

		grCol.transportStyleBottom =
			THEME === 'black' ? ShadeColorOKLCH(grCol.transportStyleBottom, 0) :
			THEME === 'blue' ? ShadeColorOKLCH(grCol.transportStyleBottom, 6) :
			THEME === 'darkblue' ? ShadeColorOKLCH(grCol.transportStyleBottom, 0) :
			THEME === 'red' ? TintColorOKLCH(grCol.transportStyleBottom, TPB === 'emboss' ? 6 : 2) :
			THEME_NEON ? ShadeColorOKLCH(grCol.transportStyleBottom, 6) :
			TintColorOKLCH(grCol.transportStyleBottom, 6);

		// * PROGRESS BAR * //
		grCol.progressBar =
			THEME === 'white' ? TintColorOKLCH(grCol.progressBar, BEVEL ? 60 : 40) :
			THEME === 'black' ? TintColorOKLCH(grCol.progressBar, 2) :
			THEME === 'reborn' || THEME === 'random' ? grCol.colLuminance < 0.02 && grCol.isColored ? TintColorOKLCH(grCol.primary, 12) : grCol.isColored && !grm.ui.noAlbumArtStub ? pl.col.bg : grCol.progressBar :
			THEME === 'blue' ? TintColorOKLCH(grCol.progressBar, 2) :
			THEME === 'darkblue' ? TintColorOKLCH(grCol.progressBar, 0) :
			THEME === 'red' ? RGB(158, 30, 30) :
			THEME_NEON ? ShadeColorOKLCH(grCol.progressBar, BEVEL ? 60 : 35) :
			CTHEME ? ShadeColorOKLCH(grCol.progressBar, 5) :
			pl.col.bg;

		// * VOLUME BAR * //
		grCol.volumeBar = grCol.progressBar;
		grCol.volumeBarFill = grCol.progressBarFill;
	}
	// #endregion

	// * PUBLIC METHODS - STYLE ALTERNATIVE 2 * //
	// #region PUBLIC METHODS - STYLE ALTERNATIVE 2
	/**
	 * Gets the style Alternative 2 background color.
	 * @param {number} baseBg - The bg color to tint/shade.
	 * @param {boolean} isBgMain - True for the Main panel (grCol.bg), false for other panels.
	 * @returns {number} The style Alternative 2 background color.
	 */
	getAlternative2Bg(baseBg, isBgMain) {
		const { THEME, CTHEME } = grAlias;
		const THEME_NEON = ['nblue', 'ngreen', 'nred', 'ngold'].includes(THEME);

		if (isBgMain) {
			return (
				THEME === 'white' ? ShadeColorOKLCH(baseBg, 6) :
				THEME === 'black' ? TintColorOKLCH(baseBg, 10) :
				THEME === 'reborn' || THEME === 'random' ? ShadeColorOKLCH(baseBg, 8) :
				THEME === 'blue' ? RGB(8, 102, 180) :
				THEME === 'darkblue' ? RGB(17, 35, 57) :
				THEME === 'red' ? RGB(95, 15, 15) :
				THEME === 'cream' ? RGB(255, 247, 240) :
				THEME_NEON ? RGB(25, 25, 25) :
				CTHEME ? ShadeColorOKLCH(baseBg, 8) : baseBg
			);
		}

		return (
			THEME === 'white' ? TintColorOKLCH(baseBg, 4) :
			THEME === 'black' ? TintColorOKLCH(baseBg, 3) :
			THEME === 'reborn' || THEME === 'random' ? TintColorOKLCH(baseBg, 5) :
			THEME === 'blue' ? RGB(20, 120, 205) :
			THEME === 'darkblue' ? RGB(18, 42, 70) :
			THEME === 'red' ? RGB(120, 22, 22) :
			THEME === 'cream' ? RGB(255, 255, 255) :
			THEME_NEON ? TintColorOKLCH(baseBg, 6) :
			CTHEME ? TintColorOKLCH(baseBg, 5) : baseBg
		);
	}

	/**
	 * Any active theme used in Options > Style > Alternative 2.
	 */
	styleAlternative2Colors() {
		const { THEME, CTHEME, BEVEL, BLEND, } = grAlias;
		const THEME_NEON = ['nblue', 'ngreen', 'nred', 'ngold'].includes(THEME);

		// * PLAYLIST * //
		pl.col.bg = this.getAlternative2Bg(pl.col.bg, false);

		pl.col.plman_bg = pl.col.bg;
		pl.col.plman_text_normal = grSet.autoHidePlman ? pl.col.bg : pl.col.plman_text_normal;

		pl.col.header_nowplaying_bg =
			THEME === 'black' && grCol.colLuminance < 0.02 && !grm.ui.noAlbumArtStub ? grCol.primary_oklch_t015 :
			THEME === 'reborn' || THEME === 'random' ? RGBtoRGBA(grCol.primary_rgb_s030, BLEND ? 60 : 40) :
			THEME === 'red' ? RGB(140, 25, 25) :
			THEME_NEON ? TintColorOKLCH(pl.col.header_nowplaying_bg, 6) :
			pl.col.header_nowplaying_bg;

		pl.col.row_nowplaying_bg = pl.col.header_nowplaying_bg;
		pl.col.row_selection_bg = pl.col.row_nowplaying_bg;

		// * LIBRARY * //
		lib.ui.col.bg = pl.col.bg;
		lib.ui.col.nowPlayingBg = pl.col.row_nowplaying_bg;

		// * BIOGRAPHY * //
		bio.ui.col.bg = pl.col.bg;

		// * MAIN * //
		grCol.bg = this.getAlternative2Bg(grCol.bg, true);

		grCol.shadow =
			THEME === 'black' ? grCol.shadow - RGBA(0, 0, 0, 80) :
			THEME_NEON ? grCol.shadow :
			grCol.shadow + RGBA(0, 0, 0, 5);

		grCol.detailsBg = pl.col.bg;
		grCol.detailsText = pl.col.row_title_normal;

		// * LOWER BAR TRANSPORT BUTTONS * //
		grCol.transportEllipseBg =
			THEME === 'white' ? TintColor(grCol.transportEllipseBg, 100) :
			THEME === 'black' ? ShadeColor(grCol.transportEllipseBg, 6) :
			THEME === 'darkblue' ? TintColor(grCol.transportEllipseBg, 0) :
			THEME === 'red' ? RGB(140, 25, 25) :
			TintColor(grCol.transportEllipseBg, 6);

		grCol.transportEllipseNormal =
			THEME === 'black' ? ShadeColor(grCol.transportEllipseNormal, 60) :
			TintColor(grCol.transportEllipseNormal, 6);

		grCol.transportEllipseHovered = TintColor(grCol.transportEllipseHovered, 6);
		grCol.transportEllipseDown = grCol.transportEllipseHovered;

		grCol.transportStyleBg =
			THEME === 'white' ? ShadeColorOKLCH(grCol.transportStyleBg, BEVEL ? 10 : 7) :
			THEME === 'darkblue' ? TintColorOKLCH(grCol.transportStyleBg, 0) :
			THEME === 'red' ? TintColorOKLCH(grCol.transportStyleBg, 2) :
			THEME === 'cream' ? RGB(230, 230, 230) :
			TintColorOKLCH(grCol.transportStyleBg, 6);

		grCol.transportStyleTop =
			THEME === 'white' ? ShadeColorOKLCH(grCol.transportStyleTop, 6) :
			THEME === 'blue' ? TintColorOKLCH(grCol.transportStyleTop, 12) :
			THEME === 'darkblue' ? TintColorOKLCH(grCol.transportStyleTop, 0) :
			THEME === 'red' ? TintColorOKLCH(grCol.transportStyleTop, 2) :
			TintColorOKLCH(grCol.transportStyleTop, 6);

		grCol.transportStyleBottom =
			THEME === 'white' ? ShadeColorOKLCH(grCol.transportStyleBottom, 6) :
			THEME === 'blue' ? ShadeColorOKLCH(grCol.transportStyleBottom, 10) :
			THEME === 'darkblue' ? TintColorOKLCH(grCol.transportStyleBottom, 0) :
			THEME === 'red' ? TintColorOKLCH(grCol.transportStyleBottom, 2) :
			TintColorOKLCH(grCol.transportStyleBottom, 6);

		// * PROGRESS BAR * //
		grCol.progressBar =
			THEME === 'white' ? TintColorOKLCH(grCol.progressBar, BEVEL ? 60 : 100) :
			THEME === 'black' ? ShadeColorOKLCH(grCol.progressBar, 16) :
			THEME === 'reborn' || THEME === 'random' ? grCol.colLuminance < 0.02 && grCol.isColored ? TintColorOKLCH(grCol.primary, 12) : pl.col.bg :
			THEME === 'blue' ? pl.col.bg :
			THEME === 'darkblue' ? pl.col.row_nowplaying_bg :
			THEME === 'red' ? TintColorOKLCH(grCol.progressBar, 0) :
			THEME_NEON ? TintColorOKLCH(grCol.progressBar, 3) :
			CTHEME ? ShadeColorOKLCH(grCol.progressBar, 2) :
			pl.col.bg;

		// * VOLUME BAR * //
		grCol.volumeBar = grCol.progressBar;
		grCol.volumeBarFill = grCol.progressBarFill;
	}
	// #endregion

	// * PUBLIC METHODS - STYLE REBORN FUSION * //
	// #region PUBLIC METHODS - STYLE REBORN FUSION
	/**
	 * Active Reborn theme used in Options > Style > Reborn fusion, Reborn fusion 2, Reborn fusion accent.
	 */
	styleRebornFusionColors() {
		const { BEVEL, BLEND, BLEND2, RF, RF2, RFA, TPB } = grAlias;

		if (!RF && !RF2 && !RFA) return;

		const { primary, secondary, ctx, theme } = { ...grm.colorThemes._createThemeContext('main') };

		// Get optimized color assignments
		const optimized = this.getThemeRebornFusionColorRoles();
		const mainColor = RF ? secondary : primary;
		const getColor = grm.colorThemes._getColor(mainColor, Color.LUM(mainColor), false, false, ctx);

		// * PLAYLIST PANEL CONTEXT * //
		const panelPrimary = optimized.playlistBg.val;
		const panelLUM = optimized.playlistBg.luminance;
		const panelSat = optimized.playlistBg.saturation / 100;

		const panelContext = {
			bevel: BEVEL, blend: BLEND, blend2: BLEND2, imgLuminance: grCol.imgLuminance, saturation: panelSat
		};

		const nowplayingColor = grm.colorSystem.applyColor(panelPrimary, panelLUM, 'oklch', 'nowPlaying.bg', panelContext);

		// * MAIN PANEL CONTEXT * //
		const mainBgLum = RF ? grCol.colLuminance2 : grCol.colLuminance;
		const mainPrimary = optimized.mainBg.val;
		const mainLUM = optimized.mainBg.luminance;
		const mainSat = optimized.mainBg.saturation / 100;

		const mainContext = {
			bevel: BEVEL, blend: BLEND, blend2: BLEND2, imgLuminance: grCol.imgLuminance, saturation: mainSat
		};

		// * PLAYLIST - MAIN COLORS * //
		pl.col.bg = RF2 ? grCol.secondary : grCol.primary;

		// * PLAYLIST - PLAYLIST MANAGER COLORS * //
		pl.col.plman_bg = pl.col.bg;
		pl.col.plman_text_normal = grSet.autoHidePlman ? pl.col.bg : pl.col.plman_text_normal;

		// * PLAYLIST - HEADER COLORS * //
		pl.col.header_nowplaying_bg = BLEND ? RGBtoRGBA(nowplayingColor, 130) : nowplayingColor;
		pl.col.header_sideMarker = optimized.sidemarker.val;
		pl.col.header_line_normal = grm.colorSystem.applyColor(panelPrimary, panelLUM, 'oklch', 'line.normal', panelContext);
		pl.col.header_line_playing = grm.colorSystem.applyColor(panelPrimary, panelLUM, 'oklch', 'line.playing', panelContext);

		// * PLAYLIST - ROW COLORS * //
		pl.col.row_nowplaying_bg = pl.col.header_nowplaying_bg;
		pl.col.row_selection_frame = pl.col.header_line_normal;
		pl.col.row_sideMarker = optimized.sidemarker.val;
		pl.col.row_disc_subheader_line = pl.col.header_line_normal;

		const dragLum = Color.LUM(optimized.sidemarker.val);
		const dragAmount = grm.colorSystem.interpolateKeyframes(grm.colorSystem.accentKeyframes, dragLum, 'value');
		const dragModified = grm.colorSystem.applyContextModifiers(dragAmount, 'accent', dragLum, mainContext);
		const dragAdjust = Math.min(dragModified * 0.4, 50);

		pl.col.row_drag_line = optimized.sidemarker.val;
		pl.col.row_drag_line_reached = dragLum > LUM.Y67
			? ShadeColorOKLCH(optimized.sidemarker.val, Math.round(dragAdjust * 0.5))
			: TintColorOKLCH(optimized.sidemarker.val, Math.round(dragAdjust));

		// * LIBRARY - MAIN COLORS * //
		lib.ui.col.bg = pl.col.bg;

		// * LIBRARY - ROW COLORS * //
		lib.ui.col.nowPlayingBg = pl.col.header_nowplaying_bg;
		lib.ui.col.sideMarker = optimized.sidemarker.val;
		lib.ui.col.selectionFrame = pl.col.header_line_normal;

		// * LIBRARY - BUTTON COLORS * //
		lib.ui.col.line = pl.col.header_line_playing;

		// * BIOGRAPHY - MAIN COLORS * //
		bio.ui.col.bg = pl.col.bg;

		// * MAIN - MAIN COLORS * //
		grCol.bg = RF ? grCol.secondary : grCol.primary;

		// * MAIN - POPUP COLORS * //
		grCol.popupBg = RGBtoRGBA(pl.col.header_nowplaying_bg, 255);
		grCol.popupText = pl.col.header_artist_playing;

		// * MAIN - TOP MENU BUTTON COLORS * //
		grCol.menuBgColor = getColor(mainColor, 'menu.bg', 'oklch');
		grCol.menuStyleBg = getColor(theme.grCol_menuStyleBg, 'menu.styleBg', 'oklch');
		grCol.menuRectStyleEmbossTop = getColor(theme.grCol_menuRectStyleEmbossTop, 'menu.styleRectEmbossTop', 'oklch');
		grCol.menuRectStyleEmbossBottom = getColor(theme.grCol_menuRectStyleEmbossBottom, 'menu.styleRectEmbossBottom', 'oklch');
		grCol.menuRectNormal = getColor(mainColor, 'menu.rect', 'rgb', false, ctx, ctx.menuBevelOrInner);
		grCol.menuRectHovered = getColor(mainColor, 'menu.rect', 'rgb', false, ctx, ctx.menuBevelOrInner);
		grCol.menuRectDown = grCol.menuRectHovered;
		grCol.menuTextNormal = getColor(theme.grCol_menuTextNormal, 'menu.text');
		grCol.menuTextHovered = getColor(theme.grCol_menuTextHovered, 'text.active');
		grCol.menuTextDown = grCol.menuTextHovered;

		// * MAIN - LOWER BAR TRANSPORT BUTTON COLORS * //
		grCol.transportEllipseBg = getColor(theme.grCol_transportEllipseBg, 'transport.bg');
		grCol.transportEllipseNormal = getColor(theme.grCol_transportEllipseNormal, 'transport.ellipse', 'oklch');
		grCol.transportEllipseHovered = theme.grCol_transportEllipseHovered;
		grCol.transportEllipseDown = theme.grCol_transportEllipseDown;
		grCol.transportStyleBg = grm.colorSystem.applyColor(RF ? grCol.secondary_rgb_s075 : grCol.primary_rgb_s075, mainBgLum, 'rgb', 'transport.styleBg', ctx);
		grCol.transportStyleTop = grm.colorSystem.applyColor(RF ? grCol.secondary_rgb_t080 : grCol.primary_rgb_t080, mainBgLum, 'rgb', 'transport.styleTop', ctx);
		grCol.transportStyleBottom = grm.colorSystem.applyColor(RF ? grCol.secondary_rgb_s075 : grCol.primary_rgb_s075, mainBgLum, 'rgb', 'transport.styleBottom', ctx);
		grCol.transportIconNormal = grm.colorSystem.applyColor(mainColor, TPB !== 'minimal' ? Color.LUM(grCol.transportEllipseBg) : mainBgLum, 'rgb', TPB !== 'minimal' ? 'transport.icon' : 'transport.iconMinimal', ctx);
		grCol.transportIconHovered = grm.colorSystem.applyColor(mainColor, TPB !== 'minimal' ? Color.LUM(grCol.transportEllipseBg) : mainBgLum, 'rgb', TPB !== 'minimal' ? 'transport.iconHovered' : 'transport.iconMinimalHovered', ctx);
		grCol.transportIconDown = theme.grCol_transportIconDown;

		// * MAIN - PROGRESS BAR COLORS * //
		const amount = grm.colorSystem.interpolateKeyframes(grm.colorSystem.progressBarKeyframes.bg, mainLUM, 'value');
		const progBarBg = grm.colorSystem.applyColor(mainPrimary, mainLUM, 'oklch', 'progressBar.bg', mainContext);
		grCol.progressBar = grm.colorSystem.validateColorContrast(grCol.bg, progBarBg, mainLUM, 'progressBar.bg', mainContext, amount);
		grCol.progressBarFill = optimized.progressFill.val;
		grCol.styleProgressBar = grm.colorSystem.applyColor(RGB(0, 0, 0), mainBgLum, 'rgb', 'progressBar.highlight', ctx);
		grCol.styleProgressBarLineTop = grm.colorSystem.applyColor(RGB(0, 0, 0), mainBgLum, 'rgb', 'progressBar.lineTop', ctx);
		grCol.styleProgressBarLineBottom = grm.colorSystem.applyColor(RGB(255, 255, 255), mainBgLum, 'rgb', 'progressBar.lineBottom', ctx);
		grCol.styleProgressBarFill = grm.colorSystem.applyColor(RGB(0, 0, 0), mainBgLum, 'oklch', 'shadow.fill', ctx);

		// * MAIN - VOLUME BAR COLORS * //
		grCol.volumeBar = getColor(theme.grCol_volumeBar, 'volumeBar.bg');
		grCol.volumeBarFill = optimized.progressFill.val;
		grCol.volumeBarFrame = grCol.transportEllipseNormal;

		// * MAIN - STYLE COLORS * //
		grCol.styleBevel     = getColor(primary, 'style.bevel', 'oklch');
		grCol.styleGradient  = getColor(mainPrimary, 'style.gradient', 'oklch', true);
		grCol.styleGradient2 = getColor(mainPrimary, 'style.gradient', 'oklch', true);
	}

	/**
	 * Assigns colors to roles using perceptual contrast.
	 * Uses global Weber contrast and JND helpers for consistent visibility.
	 * @returns {object} The role assignments {mainBg, playlistBg, progressFill, sidemarker}.
	 */
	getThemeRebornFusionColorRoles() {
		const { RF, RF2, RFA } = grAlias;

		const SAT_BOOST_THRESHOLD = 40;
		const SAT_BOOST_MULTIPLIER = 1.5;
		const GRAY_BOOST_SAT = 40;
		const GRAY_BOOST_MULTIPLIER = 1.8;

		const primary = grm.colorManager.getCachedColor(grCol.primary);
		const secondary = grm.colorManager.getCachedColor(grCol.secondary);
		const pLum = primary.luminance;
		const sLum = secondary.luminance;
		const pSat = primary.saturation;
		const sSat = secondary.saturation;

		// RFA should only tint accents, not swap backgrounds
		const mainBg = RF ? secondary : primary;
		const mainLum = RF ? sLum : pLum;
		const playlistBg = RF ? primary : RFA ? primary : secondary;
		const playlistLum = RF ? pLum : RFA ? pLum : sLum;

		// Check hue distinction
		const areDistinctHues = AreDistinctHues(primary, secondary, 90);

		// For RFA, force secondary for accents
		if (RFA) {
			return { mainBg, playlistBg, progressFill: secondary, sidemarker: secondary };
		}

		// Selection with saturation weighting
		const selectBestColor = (bgColor, bgLum, threshold, isStrict) => {
			const candidates = [
				{ color: primary,   lum: pLum, sat: pSat, name: 'primary' },
				{ color: secondary, lum: sLum, sat: sSat, name: 'secondary' }
			]
			.map(c => {
				const weber = CalcWeberContrast(c.lum, bgLum);
				const colorDist = ColorDistance(c.color.val, bgColor.val, true);
				const passesJND = HasPerceptualContrast(c.lum, bgLum);

				// Saturation and gray weighting
				const saturationBoost = c.sat > SAT_BOOST_THRESHOLD ? SAT_BOOST_MULTIPLIER : 1.0;
				const grayBoost = bgColor.isCloseToGrayscale && c.sat > GRAY_BOOST_SAT ? GRAY_BOOST_MULTIPLIER : 1.0;

				return {
					...c, weber, colorDist, passesJND, saturationBoost, grayBoost,
					finalScore: weber * saturationBoost * grayBoost
				};
			});

			// Sort by final score
			candidates.sort((a, b) => b.finalScore - a.finalScore);

			let choice = candidates[0];

			// Swap logic if hue/lum too similar
			if (choice.colorDist < threshold && !areDistinctHues) {
				const other = candidates[1];

				if (other.colorDist > choice.colorDist * 1.5) {
					choice = other;
					if (grCfg.settings.showDebugThemeLog) {
						console.log(`  ${Unicode.RightArrow} Swapped to ${choice.name} (hue contrast insufficient)`);
					}
				}
			}

			// Failsafe: JND enforcement
			if (!choice.passesJND && !areDistinctHues && isStrict) {
				const jndNeeded = CalcJNDThreshold(bgLum);
				const currentWeber = CalcWeberContrast(choice.lum, bgLum);
				const needed = jndNeeded - currentWeber;
				const percent = Math.min(needed * bgLum * 100, 15);
				const adjusted = bgLum < 0.5 ? TintColor(choice.color.val, percent) : ShadeColor(choice.color.val, percent);

				choice.color = grm.colorManager.getCachedColor(adjusted);

				if (grCfg.settings.showDebugThemeLog) {
					console.log(`  ${Unicode.RightArrow} Failsafe: ${percent.toFixed(0)}% adjustment for JND`);
				}
			}

			return choice.color;
		};

		// Apply selection
		const sidemarker = selectBestColor(playlistBg, playlistLum, 35, true);
		const progressFill = selectBestColor(mainBg, mainLum, 25, false);

		if (grCfg.settings.showDebugThemeLog) {
			const fusionMode = RF ? '1' : RF2 ? '2' : 'Accent';
			const lumMain = mainLum.toFixed(3);
			const lumPlaylist = playlistLum.toFixed(3);
			const weberSidemarker = CalcWeberContrast(Color.LUM(sidemarker), playlistLum).toFixed(2);
			const weberProgressFill = CalcWeberContrast(Color.LUM(progressFill), mainLum).toFixed(2);

			console.log(`${Unicode.ArtistPalette} Reborn Fusion ${fusionMode} (Complementary: ${areDistinctHues})`);
			console.log(`  Progress fill: ${ColToRgb(progressFill.val)} (Weber: ${weberProgressFill})`);
			console.log(`  Main: ${ColToRgb(mainBg.val)} (lum ${lumMain})`);
			console.log(`  Playlist: ${ColToRgb(playlistBg.val)} (lum ${lumPlaylist})`);
			console.log(`  Sidemarker: ${ColToRgb(sidemarker.val)} (Weber: ${weberSidemarker})`);
		}

		return { mainBg, playlistBg, progressFill, sidemarker };
	}
	// #endregion

	// * PUBLIC METHODS - STYLE INITIALIZATION * //
	// #region PUBLIC METHODS - STYLE INITIALIZATION
	/**
	 * Init all colors that are used in styles, mostly called from grm.ui.initTheme().
	 */
	initStyleColors() {
		this.setStyleBlend();

		if (grSet.styleAlternative) {
			this.styleAlternativeColors();
		}
		if (grSet.styleAlternative2) {
			this.styleAlternative2Colors();
		}

		if (grAlias.RF || grAlias.RF2 || grAlias.RFA) {
			this.initRebornFusion();
		}
	}

	/**
	 * Init style Black And White Reborn, dynamically change between style Black and white 1 and 2.
	 */
	initBlackAndWhiteReborn() {
		if (!grSet.styleBlackAndWhiteReborn) return;

		if (grCol.imgLuminance > 0.33) {
			grSet.styleBlackAndWhite2 = true; // White background
			grSet.styleBlackAndWhite = false;
		}
		else {
			grSet.styleBlackAndWhite = true; // Black background
			grSet.styleBlackAndWhite2 = false;
		}
	}

	/**
	 * Initializes style Reborn Fusion, Reborn Fusion 2, Reborn Fusion Accent.
	 */
	initRebornFusion() {
		if (!fb.IsPlaying || grm.ui.isStreaming || grm.ui.isPlayingCD || grm.ui.noAlbumArtStub) {
			return;
		}
		this.styleRebornFusionColors();
	}
	// #endregion
}
