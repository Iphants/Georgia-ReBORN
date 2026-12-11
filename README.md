# Georgia-ReBORN, osu! style

My fork of [Georgia-ReBORN](https://github.com/TT-ReBORN/Georgia-ReBORN), the foobar2000 theme by TT. I wanted my player to look like osu!'s song select, so now the album cover fills the whole window and the playlist sits on top of it as cards.

The rest of Georgia-ReBORN is still there. Don't like the osu! look? Just turn it off.

![Playlist with the cover background](docs/screenshots/playlist.jpg)

## Screenshots

The colors come from the cover, so it looks different with every album.

| Bright cover | Dark cover |
| --- | --- |
| ![Playlist on a bright cover](docs/screenshots/bright-cover.jpg) | ![Playlist on a dark cover](docs/screenshots/dark-cover.jpg) |

| Details | Biography |
| --- | --- |
| ![Details](docs/screenshots/details.jpg) | ![Biography](docs/screenshots/biography.jpg) |

| Lyrics | With album art on the left |
| --- | --- |
| ![Lyrics](docs/screenshots/lyrics.jpg) | ![Album art on the left](docs/screenshots/album-art.jpg) |

For the normal look, see the [original README](https://github.com/TT-ReBORN/Georgia-ReBORN#readme).

## What's new

**Cover background**
- The cover goes behind everything: playlist, library, biography, details and lyrics.
- It crops itself. There's an anime face detector in there, so characters (mostly) don't get their heads cut off. If it picks a bad spot, you can set the position yourself, even for just one album.
- Text, icons and the waveform turn light or dark depending on the cover, so you can still read them.
- The lower bar has its own blur. You can blur the rest of the cover too if it's too busy for you.

**Playlist**
- Every album is a card with its own cover behind it, and the tracks are rounded rows.
- Thumbnails are saved to disk, so you don't have to wait for them again next time.
- Scrolling follows your monitor's refresh rate, and slows down by itself when drawing gets heavy.

**Player controls**
- New waveform style: Pills. It has a small animation around the playhead.
- New button style: Cover color. The buttons take their color from the cover, and Play is bigger.
- Cover fade softens the edges of the album art in the normal look. This one is on by default.

## Install

You need the 64-bit version of foobar2000.

Already using foobar2000 with your own setup? Back up your profile folder first, because a new install replaces your layout.

**New install**

1. Install [foobar2000](https://www.foobar2000.org/download) as portable, 64-bit.
2. On this page, click **Code > Download ZIP**, then extract it.
3. Copy the `profile` folder into your foobar2000 folder.
4. Install all fonts from `profile\georgia-reborn\fonts\Windows`. If Windows says a font is already installed, skip it.
5. Start foobar2000.

For a standard (not portable) install, start and close foobar2000 once. Then copy what is inside `profile` to `%APPDATA%\foobar2000-v2`. The fonts are in `georgia-reborn\fonts\Windows` there.

**You already use Georgia-ReBORN x64**

1. Close foobar2000 and make a copy of your `georgia-reborn` folder.
2. Replace `georgia-reborn\scripts` and `georgia-reborn\externals` with the ones from this repository.
3. Start foobar2000.

This fork is based on the Georgia-ReBORN master branch from 25 July 2026 (`1b785b0`). If yours is from another date, or you're not sure, please do a new install instead, don't mix them.

## Turn it on

It's off by default, so don't panic if nothing changed after installing.

1. Use the Default layout: **Options > Layout > Default**.
2. Turn on **Options > Style > Blend**.
3. Turn on **Options > Style > Cover background (osu!) > Enabled**.

### My settings

Use these if you want it to look like the screenshots.

| Menu | Choose |
| --- | --- |
| Options > Theme | Reborn |
| Options > Player controls > Seekbar > Type | Waveform bar |
| Options > Player controls > Seekbar > Waveform bar > Style | Pills |
| Options > Style > Buttons > Transport | Cover color |

And in **Options > Style > Cover background (osu!)**:

| Setting | Choose |
| --- | --- |
| Veil | Light |
| Cover size | Fill window |
| Blur | None |
| Album card background | Very thin |
| Track row background | Thin |
| Info card background | Very thin |
| Top bar background | Thinnest |
| Lower bar blur | Very thin |

## Settings

All of these are in **Options > Style > Cover background (osu!)**.

| Setting | What it does |
| --- | --- |
| Show album art on the left | Shows the full cover on the left, over a two-tone version of itself |
| Veil | How strongly the cover is tinted |
| Cover size | Auto, fill the window, or show the whole cover |
| Crop position | Which part of the cover stays visible |
| Crop position for this album | The same, only for the album that is playing |
| Playlist cards | See-through or solid |
| Album card, track row, info card and top bar background | How solid each of them is |
| Lower bar blur | How strong the blur behind the controls is |
| Blur | Blurs the cover itself, when it fills the window |

## Direct2D or GDI+

You can switch in **Options > Settings > Renderer**. All the settings work in both.

- **Direct2D** uses your graphics card. I use this one.
- **GDI+** uses your processor, and it's the default. Pick this if your laptop has no graphics card. It eats a bit more memory.

Not sure? Try both and keep the one that feels smoother.

## Problems

If something in the osu! style looks broken, please open an issue here and don't bother TT with it, since that part is my doing. A screenshot, the song or cover, and which renderer you use would help a lot.

For anything else about the theme, check the [original README](https://github.com/TT-ReBORN/Georgia-ReBORN#readme) and its [FAQ](https://github.com/TT-ReBORN/Georgia-ReBORN/discussions/58) first.

## Credits

- [TT](https://github.com/TT-ReBORN) made Georgia-ReBORN, and this fork wouldn't exist without it. Georgia-ReBORN itself is based on [Georgia](https://github.com/kbuffington/Georgia) by Mordred. Everyone else who helped is listed in the [original README](https://github.com/TT-ReBORN/Georgia-ReBORN#thanks).
- [nagadomi](https://github.com/nagadomi/lbpcascade_animeface) made lbpcascade_animeface, the anime face data that the automatic crop uses.

Just a fan project, not affiliated with osu! or ppy.

## License

MIT, the same as Georgia-ReBORN. See [LICENSE.md](LICENSE.md). lbpcascade_animeface is also MIT, with its license text in [the file itself](profile/georgia-reborn/externals/animeface/lbpcascade_animeface.xml).
