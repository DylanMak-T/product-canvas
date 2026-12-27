<div align="center">

<img src="frontend/public/mark.svg" width="68" alt="Product Canvas">

# Product Canvas

[简体中文](README.md) · **English**

**Compose, check, and export a product range in five aspect ratios on your Mac.**

Choose a background, position each product, and render the whole range.<br>
Compare matching sizes side by side, then download a ZIP organized by product.

[![macOS](https://img.shields.io/badge/macOS-Apple_Silicon-172033)](#quick-start)
[![Python](https://img.shields.io/badge/Python-3.12-31689c)](backend/requirements.txt)
[![Next.js](https://img.shields.io/badge/Next.js-16-black)](frontend/package.json)
[![FastAPI](https://img.shields.io/badge/FastAPI-local-008675)](backend/app/main.py)
[![Tests](https://img.shields.io/badge/tests-73_passed-257847)](#testing-and-verification)

[Sample exports](#one-batch-from-start-to-finish) · [Quick start](#quick-start) · [Canvas controls](#canvas-controls) · [Quality checks](#quality-checks) · [Privacy](#data-and-privacy) · [Development](#extending-product-canvas)

</div>

![Product Canvas with products and backgrounds on the left, a blueberry soda preview in the middle, and position, scale, and shadow controls on the right](docs/portfolio-cover.png)

## One batch from start to finish

Imagine launching three flavors of sparkling water. Each needs a square listing image, two portraits for product pages, a vertical video cover, and a campaign banner. That adds up to 15 images. Before handing them off, you want to know two things.

- Does one can sit lower, look larger, or use a different background from the others?
- Did cleaning up the edges erase any lettering or artwork on the packaging?

Product Canvas keeps the layout for each product in a single draft. When you submit a batch, the app saves the layout used for each output. You can keep editing while the batch renders and return to review the exact images it produced.

**These three images came from the same batch.** The packaging is fictional. Click any image to open the full-resolution PNG exported by the app.

<table>
<tr><th>Square listing</th><th>Vertical cover</th><th>Campaign banner</th></tr>
<tr>
<td align="center" width="32%"><a href="docs/square.png"><img src="docs/square.png" width="210" alt="Square blueberry soda image"></a></td>
<td align="center" width="25%"><a href="docs/portrait.png"><img src="docs/portrait.png" width="132" alt="Vertical orange soda cover"></a></td>
<td align="center" width="43%"><a href="docs/landscape.png"><img src="docs/landscape.png" width="330" alt="Wide lime soda banner"></a></td>
</tr>
<tr><td align="center">1024 × 1024</td><td align="center">1080 × 1920</td><td align="center">1920 × 1080</td></tr>
</table>

The batch delivered all 15 images. For the square blueberry image, the app compared 16,492 opaque pixels inside a marked region and found zero differences. The other two products had no marked regions, so the report records that no region was set. [Read the sample report in English](docs/report.en.txt) or [inspect the original report](docs/report.txt).

## Features

| Task | What the app does | What to check yourself |
| --- | --- | --- |
| Remove a white background | Removes near-white areas connected to the image border. Brush tools let you erase or restore edges | White packaging, clear bottles, fine strands, and busy backgrounds |
| Keep a range consistent | Shares a background while saving position, scale, and shadow for each product | Whether a particular product needs its own scene |
| Export multiple sizes | Queues every selected product and size combination, including a custom size | How the background crops in tall and wide formats |
| Preserve packaging details | Compares marked regions with a scaled reference and highlights changed pixels | Whether the original wording is correct and translucent edges look natural |
| Check a delivery | Lists every product and size, with individual retries for failed images | Whether to accept a partial delivery |

## Quick start

The app and its screenshots use Simplified Chinese. This guide pairs the important controls with their on-screen labels.

### Run from source

Use an Apple Silicon Mac with macOS 14 or later for the tested setup. Install [uv](https://docs.astral.sh/uv/getting-started/installation/) and [Node.js 24](https://nodejs.org/) with npm. The launcher uses uv to create a Python 3.12 virtual environment. The first installation needs internet access. Editing, checks, and exports run locally.

```bash
git clone https://github.com/DylanMak-T/product-canvas.git
cd product-canvas
bash Start.command
```

You can also choose **Code → Download ZIP** on GitHub, extract the source, and run `bash Start.command` in the extracted directory. In a Git clone, you can double-click `Start.command` in Finder.

The launcher opens a browser tab with a blue soda can. Use that tab because the launch URL contains a one-time credential. Keep Terminal open, press **⌘S** to save, and press **Control+C** in Terminal to stop the server. No account, API key, or model download is required.

### Export your first 15 images

1. Keep the three sample products. Drag a can or edit its center coordinates in the right panel.
2. Choose **Shared background (系列共用)**. To follow the example, keep **Sky blue (晴空蓝)**, select the blueberry can, then choose **Protected regions (保护区) → Add centered box (添加居中框) → Apply (应用)**.
3. Open **Batch export (批量导出)**. Check that three products and five sizes are selected. The total should be 15.
4. Click **Confirm batch export (确认批量导出)**. When the batch finishes, open **Tasks (任务) → Review and delivery (质检与交付) → Compare products (系列对比)**.
5. Pick a size to see all three products together. Open **Check delivery (核对交付)**, verify the count, and click **Download ZIP (下载 ZIP)**.

![Three cans at the same output size with center positions and product coverage shown below each image](docs/series.png)

## Canvas controls

### Import images and refine edges

The app accepts static PNG, JPEG, and WebP images up to 20 MB per file, 10,000 pixels on the longest side, and 25 megapixels in total. The server checks the extension and decodes the file to verify its format.

- **Import products (导入商品)** accepts multiple files. If the range contains only samples, the first import replaces them in the range. You can still find them in the product layer.
- **Transparency** is preserved. For an opaque image, white removal starts at the border and follows connected light areas. This helps preserve enclosed white labels.
- **Refine edges (修边)** lets you erase or restore pixels. Applying an edit creates a copy and keeps the original for comparison.
- **Backgrounds** are center-cropped to the target frame. Check each ratio if text, people, or important details sit near an edge.

### Share a background and adjust each product

Each product keeps its own position, scale, and shadow. To change the background for one item, select **This product only (仅本款)** first. When you restore sharing, the app tells you how many backgrounds it will replace.

| Action | Control |
| --- | --- |
| Move or resize a product | Drag the product or a corner handle. Enter center X and Y values in the right panel for precise positioning |
| Nudge | Focus the canvas and use the arrow keys for 1-pixel steps. Hold Shift for 10-pixel steps |
| Inspect details | The bottom zoom controls change the view. Scale (缩放) on the right changes the exported image |
| Undo or redo | ⌘Z and ⇧⌘Z. A continuous drag counts as one edit |
| Rename and save | Click the title at the top and press ⌘S to save the draft |
| Switch products | Use the thumbnails on the left or the arrows below the canvas |

### Check details on a label

Open **Protected regions (保护区)** and draw rectangles around a logo, small print, or fine lines. You can mark up to 32 regions per product. Keep each box inside the solid area you want to compare. Click **Apply and check (应用并质检)** to preview the result, then press ⌘S to save.

![A rectangular region marks the wave pattern on the original blueberry can](docs/protection.png)

A region flags differences for review. **The brush can still edit the marked area.** If you erase part of the artwork, use the restore tool to bring it back. The cyan outlines and red difference markers appear only in the preview.

## Batch export and delivery

For a single image, click **Export (导出作品)** to preview it. Confirm to save the draft and download a 1024 × 1024 PNG with its manifest. For batch exports, choose from the following sizes.

| Ratio | Pixels | Typical use |
| --- | --- | --- |
| 1:1 | 1024 × 1024 | Search results and square product cards |
| 3:4 | 1080 × 1440 | Product pages and editorial layouts |
| 4:5 | 1080 × 1350 | Product posts |
| 9:16 | 1080 × 1920 | Vertical video covers |
| 16:9 | 1920 × 1080 | Campaign banners |
| Custom | Integer width and height from 64 to 4096 px each | One additional size per batch, distinct from the presets |

![The batch dialog lets you select products, presets, and a custom size](docs/batch.png)

Batch rendering scales the product proportionally to the shorter side of the frame and adjusts its placement to keep the full product image inside the frame. Single-image export preserves intentional cropping. A product near an edge can therefore look different in the two modes.

**Once you submit a batch**, the queue retains the draft version and layout for each image. Submit another batch to render later edits. Retrying a failed item uses the original batch settings.

The ZIP uses the product names and Chinese filenames shown below. Each product directory contains the same five sizes.

```text
001_蓝莓气泡水/
  1024x1024.png
  1080x1440.png
  1080x1350.png
  1080x1920.png
  1920x1080.png
002_橙子气泡水/
003_青柠气泡水/
交付清单.json       Delivery manifest
质检报告.txt        Quality report
```

Filters affect the preview only. In **Tasks (任务)**, retry one failed image or all failed images. To download a partial batch, acknowledge the missing items first. The server rechecks the available count and missing sequence numbers. The manifest lists failures and their causes.

![The delivery matrix shows three products in rows and five output sizes in columns](docs/delivery.png)

## Quality checks

### Review individual images and compare products

**Review images (逐张检查)** reads each file's actual dimensions and measures the visible product, excluding transparent padding. **Compare products (系列对比)** groups images by output size and skips groups with only one product.

| Check | Default trigger |
| --- | --- |
| Dimensions | Actual dimensions differ from the target, or the shorter side is under 800 px |
| Edges | The product extends outside the canvas or its smallest margin is below 2.5% of the shorter side |
| Coverage | The visible product's longer side measures less than 35% or more than 92% of the canvas's shorter side |
| Upscaling | The product exceeds 1.25 times its original pixel dimensions |
| Consistency | Center positions differ by more than 8% or coverage differs by more than 12 percentage points |
| Background | Products of the same output size use different backgrounds |

For two products, the app compares them directly. For three or more, it measures deviations from the median position and coverage. These defaults flag images for inspection. Check the requirements of your intended placement before publishing. [View the rules](backend/app/quality.py)

![Image review with thumbnails, dimensions, product coverage, and protected-region results](docs/review.png)

### How the pixel comparison works

1. Render a reference from the saved original using the output's position and scale.
2. Map the marked rectangles to output pixels, counting overlaps once.
3. Compare only fully opaque reference pixels inside the canvas. A difference in any RGBA channel counts as a changed pixel.
4. Report clipped pixels, transparent or translucent pixels, and boxes with no comparable pixels separately. A missing original or a size mismatch prevents comparison.

Read the coverage counts alongside the difference count. Zero differences means the pixels that were actually compared matched. You still need to verify the wording and colors against the physical product. [View the comparison code](backend/app/fidelity.py)

## How it works

```mermaid
flowchart TD
    A["Browser editor · React and Canvas"] -->|Import images| B["Local FastAPI service"]
    A -->|Save revision| B
    B --> C["Pillow · Decode, remove white, refine edges"]
    C --> D[("Local assets and originals")]
    B --> E[("SQLite · Drafts, jobs, and revisions")]
    E -->|Read queued items| F["Local render worker"]
    D --> F
    F --> G["Output PNGs"]
    D --> H["Compare marked regions with originals"]
    G --> H
    H --> I["Review images and compare products"]
    I -->|User confirms| J["ZIP with manifest and quality report"]
```

| Design choice | Why it matters |
| --- | --- |
| Interactive browser canvas and Pillow renderer | Dragging updates the preview immediately. Pillow renders at the requested dimensions. Check the rendered preview before delivery |
| Version checks on save | If two windows edit the same draft, the older window receives a conflict warning before it can overwrite newer changes |
| Batch snapshots and unique submission tokens | A repeated request reuses the same batch. Later edits leave queued layouts intact |
| SQLite queue and workspace file lock | One worker processes a workspace at a time. On restart, interrupted tasks return to the queue and missing outputs can be retried |
| Temporary files and atomic replacement | The worker finishes writing an image before moving it to the final path |

## Data and privacy

The browser sends images to a service on the same Mac over the loopback interface. Editing and rendering run locally. The app has no hosted image generation, cloud review, or account sync. Installing dependencies, opening external documentation, and manually downloading optional models use the network.

| Location | Contents |
| --- | --- |
| `data/<uid>/` in a source checkout | Workspace for the current operating system user |
| `~/Library/Application Support/Product Canvas/` | Separate workspace for the packaged Mac app |
| `studio.sqlite` in the workspace | Draft revisions, asset index, jobs, status, and activity records |
| `*.original`, `*.png`, and `outputs/` | Imported originals, working copies, and batch outputs |
| `setup.json` | Local settings saved after choosing an optional model directory |

- **Access.** The launcher exchanges a one-time credential for a local browser session. The service checks the host and origin and requires an additional header for writes. Keep the service on the local machine.
- **Originals.** Imported files may contain EXIF or other metadata. The workspace retains originals for comparison. The renderer encodes fresh PNGs from pixels. The app adds no encryption to the workspace, so protect it with your operating system account permissions.
- **Sharing.** Review the artwork, label text, source filenames, and draft title. Filenames can appear in product folders and reports. The app does not automatically redact names, addresses, or logos visible in an image.
- **Backups.** Quit the app before copying the entire workspace to a trusted location. Removing a product from a range leaves its original on disk. Downloading a ZIP leaves previous outputs in place. Share only the files needed for delivery.
- **Repository contents.** The samples include three fictional products, four backgrounds, and results generated from those assets. User workspaces, sessions, and private images are excluded.

## Configuration

The defaults require no configuration file. To try a new product range or test changes in a separate workspace, run the launcher with a different directory.

```bash
CANVAS_HOME="$HOME/ProductCanvasDemo" CANVAS_PORT=0 bash Start.command
```

| Variable | Default | Purpose |
| --- | --- | --- |
| `CANVAS_HOME` | `data/<uid>` under the repository root | Select a writable workspace. Use an absolute path for consistent results |
| `CANVAS_PORT` | `13870` from source, `0` in the packaged app | Set to 0 to let macOS pick an available port. The launcher opens the browser |

**Optional local models.** The guide on the right can check the structure of a FLUX.2 klein directory you select. A recognized directory does not establish that inference works. Product Canvas does not install or run models automatically. You can generate a background in another tool and choose **Import local background (导入本地背景)**.

## Local HTTP API

All paths below start with `/api/v1`. The API serves the same-origin editor. The launcher starts the session exchange. All other requests require a session cookie. Every non-GET request also requires `X-Studio: 1`. See [main.py](backend/app/main.py) for the route definitions.

| Method | Path | Purpose |
| --- | --- | --- |
| POST | `/session` | Exchange the one-time credential for a browser session |
| GET / PUT | `/studio` | Read the draft and assets or save a versioned draft |
| POST | `/assets?kind=product` or `/assets?kind=background` | Upload an image in the multipart field `file` |
| GET | `/assets/{key}`, `/assets/{key}/original` | Read the working image or a PNG rendering of the original product |
| POST | `/assets/{key}/refine` | Apply brush strokes to create a refined copy |
| POST | `/review`, `/exports` | Preview single-image checks or export a saved version |
| GET / POST | `/batches` | List jobs or submit products and output sizes |
| GET | `/batches/{key}/review` | Read the batch review |
| GET | `/batches/{key}/images/{seq}` | Read an output image, optionally with `thumb=true` or `diff=true` |
| POST | `/batches/{key}/retry` | Retry one or all failed items |
| GET | `/batches/{key}/archive` | Recheck delivery status and download the ZIP |
| GET / POST | `/setup` | Read model directory status or open the system folder picker |

<details>
<summary>Batch request example, version conflicts, and missing items</summary>

After saving, the editor submits the returned version, product IDs from the current range, selected dimensions, and a unique submission token. This example shows the request format.

```json
{
  "version": 2,
  "confirmed": true,
  "products": ["berry", "citrus", "lime"],
  "sizes": [[1024, 1024], [1080, 1440]],
  "token": "00000000-0000-4000-8000-000000000001"
}
```

This request queues six images. Reuse the token when retrying the same submission. Generate a new token for a new batch. The token prevents duplicate jobs and is independent of the browser credential.

- `403` indicates a local access check failed or the session expired. Reopen the editor through the launcher.
- `409` indicates the draft version or batch state changed. Reload it and ask the user to confirm.
- `413` or `422` indicates a size, format, or parameter issue. The response includes `error.code` and `error.message`.
- For partial delivery, the editor sends `partial`, `expected`, and `missing`. The server checks these against the available outputs.

</details>

## Testing and verification

On an Apple Silicon Mac, **52 backend tests and 21 frontend tests passed**, along with ESLint and the production build. A browser check in a fresh workspace covered saving and reloading, marking a region, downloading a batch, importing a file, and exporting a single image.

| Area | Coverage |
| --- | --- |
| Files and sessions | File types, paths, transparency, requests without a session, one-time access, and cross-origin requests |
| Editor | Product switching, shared backgrounds, independent layouts, undo and redo, and sample replacement |
| Quality checks | Single-channel changes, overlapping boxes, clipping, translucent pixels, and missing originals |
| Delivery | Batch snapshots, retries, partial downloads, actual PNG dimensions, and source metadata isolation |

Run these commands from the repository root to repeat the checks.

```bash
(cd backend && uv venv --python 3.12 && uv pip install -r requirements.txt && .venv/bin/python -m pytest -q)
(cd frontend && npm ci && npm test -- --run && npm run lint && NEXT_TELEMETRY_DISABLED=1 npm run build)
```

### Build the standalone Mac app

Use an Apple Silicon Mac with Xcode Command Line Tools and a standalone Python 3.12 installation managed by uv. Complete the dependency installation and frontend build above, then run the following command from the repository root.

```bash
backend/.venv/bin/python scripts/package_mac.py
```

The script compiles the native launcher, bundles the runtime and static frontend, and checks the local signature and ZIP archive. It writes `release/ProductCanvas-Mac-arm64.zip`. This build uses an ad hoc signature and has no Developer ID signature or Apple notarization. If macOS blocks it, keep your security settings in place and run from source.

## Extending Product Canvas

| Change | Start here | Verify |
| --- | --- | --- |
| Canvas interactions, sizing, and history | [Board.tsx](frontend/app/Board.tsx) · [editor.ts](frontend/app/editor.ts) · [history.ts](frontend/app/history.ts) | Preview position, keyboard nudging, product switching, and undo |
| Add an aspect ratio | [Batch.tsx](frontend/app/Batch.tsx) · [batches.py](backend/app/batches.py) | Update editor options, backend presets, and the size count limit together |
| White removal and edge refinement | [images.py](backend/app/images.py) · [series.py](backend/app/series.py) | Enclosed white labels, transparent edges, and restoration from the original |
| Composition rules | [quality.py](backend/app/quality.py) · [reviewModel.ts](frontend/app/reviewModel.ts) | Grouping by dimensions, thresholds, and report wording |
| Protected regions | [Protection.tsx](frontend/app/Protection.tsx) · [fidelity.py](backend/app/fidelity.py) | Original images, scaling, overlaps, and clipping |
| Storage fields | [store.py](backend/app/store.py) · [Database migrations](backend/alembic/versions) | Upgrades in both new and existing workspaces |
| Launch and packaging | [launch.py](scripts/launch.py) · [MacLauncher.m](scripts/MacLauncher.m) · [package_mac.py](scripts/package_mac.py) | First launch, reopening, quitting, and separate data directories |

## Frequently asked questions

**Why can't I open a draft by typing the local address into my browser?**

The launcher opens a one-time URL. Use the same browser session. If necessary, stop and restart the source launcher or click the packaged app's Dock icon.

**Why are earlier products still visible after an export?**

The workspace retains previous assets. Choose **Remove from range (移出本款)** to change the current selection. For an independent draft, choose another `CANVAS_HOME`.

**Can a team edit together or host the app on GitHub Pages?**

The app supports one active draft per local workspace. It requires a local render service, database, and queue. Static hosting alone cannot run those components. Edit in one window at a time.

**Can the app generate backgrounds or proofread packaging?**

You can use built-in backgrounds or import your own. The checks measure geometry and pixels. The app has no integrated model inference, OCR proofreading, or automatic publishing to stores.

## Documentation and licensing

[First launch](docs/first-run.en.txt) · [Sample report](docs/report.en.txt) · [Backend tests](backend/tests) · [Frontend source and tests](frontend/app) · [Toolkit license](docs/toolkit-license.txt)

The repository retains the development toolkit's copyright and license notice for the relevant toolkit code. No separate open-source license has been selected for the project as a whole. Third-party dependencies retain their respective licenses.
