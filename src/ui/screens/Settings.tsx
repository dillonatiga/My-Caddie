import { useEffect, useState } from 'preact/hooks';
import { requestPersistence } from '../../db/db';
import { backupFileName, exportBackup, importBackup } from '../../services/backup';
import { updateSettings, useSettings } from '../../services/settings';
import { Seg, TabBar, errorText, toast } from '../components/common';

declare const __APP_VERSION__: string;

export function SettingsScreen() {
  const s = useSettings();
  const [persisted, setPersisted] = useState<boolean>();
  const [key, setKey] = useState(s.linzKey);

  useEffect(() => {
    navigator.storage?.persisted?.().then(setPersisted).catch(() => setPersisted(false));
  }, []);

  async function doExport() {
    const blob = await exportBackup();
    const name = backupFileName();
    const file = new File([blob], name, { type: 'application/json' });
    // On iPhone the share sheet lets you "Save to Files" (iCloud Drive).
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: name });
        return;
      } catch (e) {
        if (e instanceof DOMException && e.name === 'AbortError') return;
      }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }

  async function doImport(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const f = input.files?.[0];
    input.value = '';
    if (!f) return;
    try {
      const n = await importBackup(f);
      toast(`Restored ${n} items`);
    } catch (err) {
      toast(errorText(err));
    }
  }

  return (
    <div class="page">
      <h1>Settings</h1>

      <div class="section stack">
        <h2>Distances</h2>
        <Seg label="Units" value={s.units} options={[['m', 'Metres'], ['yd', 'Yards']]} onChange={(units) => updateSettings({ units })} />
      </div>

      <div class="section stack">
        <h2>Look</h2>
        <Seg label="Theme" value={s.theme} options={[['auto', 'Match phone'], ['light', 'Light'], ['dark', 'Dark']]} onChange={(theme) => updateSettings({ theme })} />
        <p class="muted">Light is easiest to read in bright sun.</p>
      </div>

      <div class="section stack">
        <h2>Satellite map</h2>
        <Seg label="Imagery" value={s.imagery} options={[['esri', 'Esri (no setup)'], ['linz', 'LINZ (NZ, sharper)']]} onChange={(imagery) => updateSettings({ imagery })} />
        {s.imagery === 'linz' && (
          <div class="card stack">
            <p>
              LINZ aerial photos are free from the NZ government and usually sharper on NZ courses. Get a free key at{' '}
              <a href="https://basemaps.linz.govt.nz" target="_blank" rel="noopener">
                basemaps.linz.govt.nz
              </a>{' '}
              (sign in, then "API key"), and paste it here.
            </p>
            <label class="field">
              <span>LINZ API key</span>
              <input value={key} autoComplete="off" autoCapitalize="off" spellcheck={false} onInput={(e) => setKey(e.currentTarget.value)} placeholder="c01h…" />
            </label>
            <button class="primary block" onClick={() => (updateSettings({ linzKey: key.trim() }), toast('Key saved'))}>
              Save key
            </button>
            {!s.linzKey && <p class="muted">Until a key is saved, the Esri map is used.</p>}
          </div>
        )}
        <p class="muted">After switching, save each course's map for offline use again.</p>
      </div>

      <div class="section stack">
        <h2>During a round</h2>
        <label class="toggle">
          <input type="checkbox" checked={s.keepAwake} onChange={(e) => updateSettings({ keepAwake: e.currentTarget.checked })} />
          Keep the screen on
        </label>
        <label class="toggle">
          <input type="checkbox" checked={s.fakeGps} onChange={(e) => updateSettings({ fakeGps: e.currentTarget.checked })} />
          Practice mode (fake GPS for testing at home)
        </label>
        {s.fakeGps && <p class="hint">On the round screen, tap the pin button, then tap the map to pretend you're standing there.</p>}
      </div>

      <div class="section stack">
        <h2>Your data</h2>
        <p>
          Everything is stored only on this phone.
          {persisted === false && ' Safari may clear website data you have not used for a while, so add this app to your Home Screen and keep a backup.'}
          {persisted === true && ' The phone has agreed to keep it safe.'}
        </p>
        {persisted === false && (
          <button class="block" onClick={async () => setPersisted(await requestPersistence())}>
            Ask the phone to keep my data
          </button>
        )}
        <button class="primary block" onClick={doExport}>
          Back up (save a file)
        </button>
        <label class="btn block">
          Restore from a backup
          <input type="file" accept="application/json,.json" style="display:none" onChange={doImport} />
        </label>
      </div>

      <div class="section">
        <h2>About</h2>
        <p class="muted">
          NZ Golf {__APP_VERSION__}. Course data © OpenStreetMap contributors (ODbL). Handicap figures, when they arrive, are an unofficial estimate: your official index comes from Golf NZ.
        </p>
      </div>
      <TabBar active="settings" />
    </div>
  );
}
