# NZ Golf

A personal golf GPS, course-mapping and scoring app for New Zealand courses. It's a web app: open it once in Safari on your iPhone, add it to your Home Screen, and from then on it works like a normal app, including with no signal on the course.

Your courses and rounds are stored **only on your phone**. Nothing is sent anywhere except requests for course maps (OpenStreetMap) and satellite photos.

## Put it on your iPhone

1. Open the app's link in **Safari**. It must be Safari, not Chrome.
2. Tap the **Share** button (the square with an arrow), then **Add to Home Screen**, then **Add**.
3. Open **NZ Golf** from your Home Screen. The first time you open a round it asks to use your location: choose **Allow While Using App**.

If location never asks, or says it's off: open the iPhone **Settings → Privacy & Security → Location Services**, make sure it's on, tap **Safari Websites**, choose **While Using the App**, and turn **Precise Location** on.

**Updates install themselves.** When a new version is published, close the app fully (swipe it away) and open it again.

## Phase 1: what to try

### At home

1. **Settings**: choose metres or yards, Light or Dark, and turn on **Practice mode**.
2. **Courses → Download course list**, then search for your club and tap it. The app downloads any holes, greens, bunkers and water already on OpenStreetMap.
3. Open the course. The hole grid shows what is mapped (solid = tee and green set).
4. **Map this course**: for each hole, tap the tee, then the middle of the green. Optionally tap the front and back of the green, and any bunkers or water. Tap a hazard you added to select it and delete it. Use **Next hole** to move on.
5. **Scorecard, ratings and slope**: enter par, stroke index and lengths, and the Course Rating and Slope Rating for your tees, from the club's scorecard or the Golf NZ app.
6. **Play this course**. With practice mode on, tap the pin button, then tap the map to pretend you're standing there. Check:
   - front / centre / back distances
   - tap anywhere on the map: you get the distance to that spot and from it to the green
   - hazards ahead, with distances to reach and carry them
   - swipe the distances panel left or right, or use the arrows, to change hole
   - pretend to walk off a green to the next tee: the hole changes by itself after a few seconds
7. On the course page, tap **Save map for offline use** while on Wi-Fi.

### On the course

Turn **Practice mode** off. Open the round from the tee. Things to check:

- Does it pick the right hole as you walk to each tee?
- Do the distances match the course's markers or sprinkler heads?
- Is any hole mapped wrongly? The tap-to-place map also has a **locate button**: stand on the tee (or the middle of the green) and tap it to drop the point exactly where you are.
- How much battery did the round use?

## Good to know

- **GPS only runs while the app is on screen.** Phone GPS is usually accurate to 3 to 5 metres; the accuracy shows at the top left of the map.
- **Battery saving:** when you stand still for 40 seconds the GPS checks only every 15 seconds. Walking between a green and the next tee, it checks every 6 seconds. It switches off whenever the app isn't on screen.
- **Back up** from Settings now and then: it saves a file you can keep in iCloud Drive. Safari can clear website data on a phone that is short of space, although apps added to the Home Screen are much safer from this.
- **Satellite photos:** Esri works with no setup. LINZ aerial photos are usually sharper in NZ: get a free key at basemaps.linz.govt.nz and paste it in Settings.
- Course data © OpenStreetMap contributors. If you map a course well here, you could also add it to OpenStreetMap so it's there for everyone.

## Plan

- **Phase 1 (this version):** course search, mapping by hand, scorecard data, live GPS distances, hazards, target distances, hole detection, offline maps, backup.
- **Phase 2:** score entry, Stableford and stroke play, saving rounds.
- **Phase 3:** My Bag, club recommendations, shot tracking, learning your distances.
- **Phase 4:** World Handicap System estimate, with tests and history.
- **Phase 5:** stats and the extra features.

---

### For developers

```bash
npm install
npm run dev        # local server
npm test           # unit tests (geometry, hole detection, OSM parsing)
npm run build      # production build into dist/
```

Built with Vite, TypeScript, Preact, Leaflet (+ leaflet-rotate), Dexie (IndexedDB) and vite-plugin-pwa. Pushing to `main` tests, builds and publishes to GitHub Pages (`.github/workflows/deploy.yml`).
