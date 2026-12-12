# Screenshots

These screenshots show MX with its demo data. The artists, songs, and sales are fictional. The three artist pictures are photos that their owner gave to MX. [`server/scripts/demo-media.sh`](../../server/scripts/demo-media.sh) made the other pictures and the sounds, and [`server/api/db/seed/demo.ts`](../../server/api/db/seed/demo.ts) holds the rows. The screenshots and the demo media use the same license as the code: Apache-2.0.

| File | What it shows | Where it is used |
|---|---|---|
| `iphone-app.webp` | The iPhone feed, the artist page for Harbor Lights, the song player, and the Dial | `README.md`, `ios/README.md` |
| `dashboard-project.webp` | The artist dashboard, with the project "Slow Tide" | `README.md`, `server/README.md` |
| `dashboard-earnings.webp` | The Earnings page, with the Lifetime period | `README.md` |

## Make the screenshots again

1. Run `yarn reset --yes` and then `yarn start` in `server/`, so that only the demo data is present.
2. Sign in on the web as `2015550123` with the code `123456`. Use a browser window that is 1440 by 900 pixels.
3. Take the dashboard screenshots on `/projects/harbor-lights/slow-tide` and `/earnings/harbor-lights`. On the Earnings page, select **Lifetime**.
4. Run the iPhone app in an iPhone 17 Pro Simulator. Read "Build and test" in [`ios/AGENTS.md`](../../ios/AGENTS.md).
5. Take each iPhone screenshot with `xcrun simctl io booted screenshot <file>.png`.
6. Convert the files to WebP with ImageMagick. For the iPhone image, resize each screen to 360 pixels wide, round the corners, and put the four screens side by side.

Do not add screenshots that show real people, real artists, or their music, unless you have their written permission.
