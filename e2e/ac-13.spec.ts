import { expect, test } from '@playwright/test';

// AC-13 (U5): the kit loader (src/modules/web/kit) on real .riv files: base kit = kitgen Button (button.riv + metrics),
// active kit = a public asset from playground/probe/assets. Checks a real rive.load, artboard choice per primitive,
// Tokens read from the file, and that unknown artboards in the user kit break nothing.
test.describe('AC-13 kit loader', () => {
  test.setTimeout(120_000);

  test('active wins, base fills the gaps, unknown artboards are skipped, tokens come from Tokens', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    await page.goto('/playground/kit/index.html');
    const r = await page.evaluate(async () => {
      const p = await window.kitPage;
      const rating = new URL('/playground/probe/assets/rating.riv', location.href).href;
      const baseOnly = await p.load();
      const same = await p.load(p.buttonUrl); // active kit that also has Button
      const user = await p.load(rating); // active kit with only foreign artboards
      const res = {
        ratingArtboards: p.names(user.files.active!),
        baseOnly: p.resolveInfo(baseOnly, 'Button'),
        same: p.resolveInfo(same, 'Button'),
        userButton: p.resolveInfo(user, 'Button'),
        userText: p.resolveInfo(user, 'Text'),
        tokens: user.kit.tokens,
        measure: user.kit.measure('body', 'hello', 500),
      };
      for (const k of [baseOnly, same, user]) k.dispose();
      return res;
    });
    expect(errors).toEqual([]);
    expect(r.ratingArtboards).not.toContain('Button'); // unknown artboards only
    expect(r.baseOnly).toMatchObject({ source: 'base', isBase: true, isActive: false });
    expect(r.same).toMatchObject({ source: 'active', isActive: true, isBase: false }); // active beats base
    expect(r.userButton).toMatchObject({ source: 'base', artboard: 'Button', isBase: true }); // gap filled from base
    expect(r.userText).toBeNull(); // nowhere, no Fallback anywhere: skipped
    expect(r.tokens).toEqual({ space: 8, radius: 12, textScale: 1, springStiffness: 170, springDamping: 26, enterStagger: 30 });
    expect(r.measure.w).toBeGreaterThan(0);
  });
});
