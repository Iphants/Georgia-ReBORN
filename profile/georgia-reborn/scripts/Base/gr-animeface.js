'use strict';

/////////////////////////////////////////////////////////////////////////////////
// * Georgia-ReBORN: osu! style - Anime face detector for the cover auto crop  * //
/////////////////////////////////////////////////////////////////////////////////


/**
 * Anime face detector: a plain-JS evaluator for OpenCV LBP cascades, used with lbpcascade_animeface
 * (Copyright (C) 2011 nagadomi, MIT License, georgia-reborn/externals/animeface/lbpcascade_animeface.xml).
 * Mirrors cv::CascadeClassifier::detectMultiScale (grayscale, equalizeHist, bilinear pyramid, LBP stumps,
 * groupRectangles), checked against OpenCV 4.10 on 80 covers: 126 of 128 faces the same.
 * The cascade is read from animeface.json, the same data as the XML in a compact form.
 */
const AnimeFaceDetector = {
	file: `${fb.ProfilePath}georgia-reborn\\externals\\animeface\\animeface.json`,
	cascade: null,
	loadFailed: false,

	/** @returns {boolean} True when the cascade is loaded (read once, on first use). */
	load() {
		if (this.cascade) return true;
		if (this.loadFailed) return false;
		try {
			const text = Open(this.file, 65001);
			const data = text ? JSON.parse(text) : null;
			if (data && Array.isArray(data.stages) && Array.isArray(data.features)) this.cascade = data;
		} catch (e) {
			console.log('>>> anime face detector: could not read animeface.json', e);
		}
		this.loadFailed = !this.cascade;
		return !!this.cascade;
	},

	/**
	 * Gray (BT.601, OpenCV fixed point) + histogram equalisation.
	 * @param {Uint8Array} data - Pixel data.
	 * @param {number} w - Width.
	 * @param {number} h - Height.
	 * @param {number} bpp - Bytes per pixel.
	 * @param {number} stride - Bytes per row.
	 * @param {boolean} bgr - True when the data is BGR(A).
	 * @returns {Uint8Array} The equalised gray image.
	 */
	toGray(data, w, h, bpp, stride, bgr) {
		const g = new Uint8Array(w * h);
		const ri = bgr ? 2 : 0, bi = bgr ? 0 : 2;
		for (let y = 0; y < h; y++) {
			for (let x = 0; x < w; x++) {
				const o = y * stride + x * bpp;
				g[y * w + x] = (data[o + ri] * 4899 + data[o + 1] * 9617 + data[o + bi] * 1868 + 8192) >> 14;
			}
		}
		const hist = new Int32Array(256);
		for (let i = 0; i < g.length; i++) hist[g[i]]++;
		let i0 = 0;
		while (i0 < 255 && !hist[i0]) i0++;
		const total = g.length;
		if (hist[i0] === total) { g.fill(i0); return g; }
		const scale = 255 / (total - hist[i0]);
		const lut = new Uint8Array(256);
		let sum = 0;
		for (let i = i0 + 1; i < 256; i++) {
			sum += hist[i];
			lut[i] = Math.min(255, Math.max(0, Math.round(sum * scale)));
		}
		for (let i = 0; i < g.length; i++) g[i] = lut[g[i]];
		return g;
	},

	/** Bilinear resize (OpenCV INTER_LINEAR pixel centres). */
	resize(src, sw, sh, dw, dh) {
		const dst = new Uint8Array(dw * dh);
		const fxs = new Float32Array(dw), xs = new Int32Array(dw);
		const sx = sw / dw, sy = sh / dh;
		for (let x = 0; x < dw; x++) {
			let fx = (x + 0.5) * sx - 0.5;
			let ix = Math.floor(fx); fx -= ix;
			if (ix < 0) { ix = 0; fx = 0; }
			if (ix >= sw - 1) { ix = sw - 1; fx = 0; }
			xs[x] = ix; fxs[x] = fx;
		}
		for (let y = 0; y < dh; y++) {
			let fy = (y + 0.5) * sy - 0.5;
			let iy = Math.floor(fy); fy -= iy;
			if (iy < 0) { iy = 0; fy = 0; }
			if (iy >= sh - 1) { iy = sh - 1; fy = 0; }
			const r0 = iy * sw, r1 = Math.min(iy + 1, sh - 1) * sw;
			for (let x = 0; x < dw; x++) {
				const ix = xs[x], fx = fxs[x], ix1 = Math.min(ix + 1, sw - 1);
				const top = src[r0 + ix] * (1 - fx) + src[r0 + ix1] * fx;
				const bot = src[r1 + ix] * (1 - fx) + src[r1 + ix1] * fx;
				dst[y * dw + x] = Math.round(top * (1 - fy) + bot * fy);
			}
		}
		return dst;
	},

	/**
	 * Finds faces.
	 * @param {Uint8Array} gray - Equalised gray image.
	 * @param {number} w - Width.
	 * @param {number} h - Height.
	 * @param {object} [opt] - scaleFactor (1.1), minNeighbors (3), minSize (20), maxFactor (no limit: largest window = maxFactor x 24 px).
	 * @returns {Array<{x: number, y: number, w: number, h: number, n: number}>} Faces in pixels of `gray`.
	 */
	detect(gray, w, h, opt = {}) {
		const c = this.cascade;
		if (!c) return [];
		const scaleFactor = opt.scaleFactor || 1.1;
		const minNeighbors = opt.minNeighbors !== undefined ? opt.minNeighbors : 3;
		const minSize = opt.minSize || 20;
		const maxFactor = opt.maxFactor || Infinity;
		const ow = c.width, oh = c.height;
		const raw = [];
		for (let factor = 1; factor <= maxFactor; factor *= scaleFactor) {
			const winW = Math.round(ow * factor), winH = Math.round(oh * factor);
			if (winW > w || winH > h) break;
			if (winW < minSize || winH < minSize) continue;
			const iw = Math.round(w / factor), ih = Math.round(h / factor);
			if (iw < ow || ih < oh) break;
			const img = factor === 1 ? gray : this.resize(gray, w, h, iw, ih);
			// * Integral image
			const W1 = iw + 1;
			const sum = new Int32Array(W1 * (ih + 1));
			for (let y = 0; y < ih; y++) {
				let row = 0;
				for (let x = 0; x < iw; x++) {
					row += img[y * iw + x];
					sum[(y + 1) * W1 + x + 1] = sum[y * W1 + x + 1] + row;
				}
			}
			// * Corner offsets of every feature's 3x3 cell grid for this integral width (16 points per feature)
			const feats = c.features;
			const offs = new Int32Array(feats.length * 16);
			for (let f = 0; f < feats.length; f++) {
				const [fx, fy, fw, fh] = feats[f];
				for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) offs[f * 16 + j * 4 + i] = (fy + j * fh) * W1 + fx + i * fw;
			}
			const step = factor > 2 ? 1 : 2;
			const maxX = iw - ow, maxY = ih - oh;
			for (let y = 0; y < maxY; y += step) {
				for (let x = 0; x < maxX; x += step) {
					if (this.evaluate(sum, offs, y * W1 + x)) {
						raw.push({ x: Math.round(x * factor), y: Math.round(y * factor), w: winW, h: winH });
					}
				}
			}
		}
		return this.group(raw, minNeighbors, 0.2);
	},

	/** Runs every stage on the window whose top-left integral index is `base`; true when it passes all of them. */
	evaluate(sum, offs, base) {
		const stages = this.cascade.stages;
		for (let s = 0; s < stages.length; s++) {
			const stage = stages[s];
			const weak = stage.w;
			let total = 0;
			for (let k = 0; k < weak.length; k++) {
				const wk = weak[k];
				const o = wk[0] * 16;
				const p0 = sum[base + offs[o]], p1 = sum[base + offs[o + 1]], p2 = sum[base + offs[o + 2]], p3 = sum[base + offs[o + 3]];
				const p4 = sum[base + offs[o + 4]], p5 = sum[base + offs[o + 5]], p6 = sum[base + offs[o + 6]], p7 = sum[base + offs[o + 7]];
				const p8 = sum[base + offs[o + 8]], p9 = sum[base + offs[o + 9]], p10 = sum[base + offs[o + 10]], p11 = sum[base + offs[o + 11]];
				const p12 = sum[base + offs[o + 12]], p13 = sum[base + offs[o + 13]], p14 = sum[base + offs[o + 14]], p15 = sum[base + offs[o + 15]];
				const cv = p5 - p6 - p9 + p10;
				const code = (p0 - p1 - p4 + p5 >= cv ? 128 : 0) | (p1 - p2 - p5 + p6 >= cv ? 64 : 0) | (p2 - p3 - p6 + p7 >= cv ? 32 : 0) |
					(p6 - p7 - p10 + p11 >= cv ? 16 : 0) | (p10 - p11 - p14 + p15 >= cv ? 8 : 0) | (p9 - p10 - p13 + p14 >= cv ? 4 : 0) |
					(p8 - p9 - p12 + p13 >= cv ? 2 : 0) | (p4 - p5 - p8 + p9 >= cv ? 1 : 0);
				total += (wk[1 + (code >> 5)] & (1 << (code & 31))) ? wk[9] : wk[10];
			}
			if (total < stage.t) return false;
		}
		return true;
	},

	/** cv::groupRectangles: cluster similar windows, average them, keep clusters with more than `thr` members. */
	group(rects, thr, eps) {
		const n = rects.length;
		const parent = new Int32Array(n);
		for (let i = 0; i < n; i++) parent[i] = i;
		const find = (i) => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
		for (let i = 0; i < n; i++) {
			for (let j = i + 1; j < n; j++) {
				const a = rects[i], b = rects[j];
				const delta = eps * (Math.min(a.w, b.w) + Math.min(a.h, b.h)) * 0.5;
				if (Math.abs(a.x - b.x) <= delta && Math.abs(a.y - b.y) <= delta &&
					Math.abs(a.x + a.w - b.x - b.w) <= delta && Math.abs(a.y + a.h - b.y - b.h) <= delta) {
					parent[find(i)] = find(j);
				}
			}
		}
		const acc = new Map();
		for (let i = 0; i < n; i++) {
			const r = find(i);
			const g = acc.get(r) || { x: 0, y: 0, w: 0, h: 0, n: 0 };
			g.x += rects[i].x; g.y += rects[i].y; g.w += rects[i].w; g.h += rects[i].h; g.n++;
			acc.set(r, g);
		}
		const groups = [...acc.values()].map(g => ({ x: Math.round(g.x / g.n), y: Math.round(g.y / g.n), w: Math.round(g.w / g.n), h: Math.round(g.h / g.n), n: g.n }));
		const out = [];
		for (const r1 of groups) {
			if (r1.n <= thr) continue;
			let inside = false;
			for (const r2 of groups) {
				if (r2 === r1 || r2.n <= thr) continue;
				const dx = Math.round(r2.w * eps), dy = Math.round(r2.h * eps);
				if (r1.x >= r2.x - dx && r1.y >= r2.y - dy && r1.x + r1.w <= r2.x + r2.w + dx && r1.y + r1.h <= r2.y + r2.h + dy &&
					(r2.n > Math.max(3, r1.n) || r1.n < 3)) { inside = true; break; }
			}
			if (!inside) out.push(r1);
		}
		return out;
	}
};
