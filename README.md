# New Ground for Hevy

See each lift as land you have taken.

![Bench press: three years of records as layers of land](screenshots/1-one-lift.png)

Left to right is reps. Height is the heaviest weight you have done for that many reps. Each layer is about three months, or longer when your log is long: the darkest is your oldest work, and red is what you won in the last 90 days. A dashed line shows your best in those same 90 days wherever it is below the edge. The gap is ground you did not hold. Where you did no sets at all, the land says so. Pale ground with a red edge is a rep count you reached for the first time.

A line chart of your best set shows one number over time. This shows every rep range at once, so you can see that your triples moved, that your sets of twelve have not moved since January, and whether you have even tried.

- Drag the date to see the land as it stood on any day, or press Replay to watch it grow.
- Point at a rep count, or use the arrow keys, to see the exact set and date behind it, and what you did there lately.
- The page below draws every lift you do, with new ground in red.
- Save any lift as an image.

## What the numbers mean

- Every number is a set you logged. There is no estimated one-rep max.
- A set of 5 also counts as a record for 1 to 4 reps, if it is heavier than what you did there. Those numbers are grey.
- Warm-up sets are left out. Drop sets and sets to failure count.
- Weighted bodyweight lifts start from a band for your body. Assisted lifts rise as you need less help. Lifts with reps only grow to the right.
- Lifts logged by time or distance are not drawn. The page names them.
- With weight, reps stop at 30 and a longer set counts as 30. Lifts with reps only go as far as you did.
- A set logged with no weight on a weighted lift counts as no weight.
- Between rep counts the shoreline is a smooth join, not data.

## Your data

New Ground asks Hevy for read access only. The server passes your log to your browser and keeps none of it. Workout names, notes and photos are dropped before they leave the server. While the log is being read, the Hevy access token is in an encrypted cookie that scripts cannot read. The page deletes that cookie as soon as reading ends. The refresh token is thrown away. Your log stays in the open tab. Disconnect or close the tab to remove it.

No AI looks at your data.

## Run it

Node 22 or newer. There is nothing to install.

```bash
npm test
```

```bash
npm run dev
```

The second command serves the whole app at http://localhost:8787 with a stand-in for Hevy, so you can try Connect without an account. `LOG=empty`, `cardio`, `first` or `huge` picks another kind of lifter, `UNIT=lbs` switches units, and `FAIL=429` makes Hevy busy.

## Put it online

1. Deploy to Cloudflare Workers with `npm run deploy`.
2. Create a Hevy OAuth app with the scopes `read-workout`, `read-exercise` and `read-profile`. Its callback is `https://YOUR-ADDRESS/auth/callback`.
3. Store `HEVY_CLIENT_ID`, `HEVY_CLIENT_SECRET` and `SESSION_SECRET` (32 or more random characters) with `npx wrangler@4 secret put NAME`.

Hevy allows 1,000 calls per address every five minutes. Reading 2,000 workouts takes about 200.

## Where things are

| File | What it does |
|---|---|
| `public/model.js` | Turns workouts into records |
| `public/draw.js` | Draws one lift |
| `public/app.js` | Page, date bar, loading |
| `public/demo.js` | The invented lifter |
| `src/worker.js` | Hevy sign-in and three read-only routes |

An independent companion for Hevy. Not made or endorsed by Hevy.

MIT licence. Built with help from AI coding tools.
