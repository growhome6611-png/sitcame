SiteCam V9.0 RC8.3 - Classic workflow, pin style and report performance
Update v8-internal only. Keep paths; do not clear browser data or change Firebase.
API version remains 9.0.0-rc.8.1: no server/schema/permission change.
Quick note has only safety/quality and five fields, typed A/B/C/D; state stays in
full editor. New pins require choosing safety/quality; older categories and
missing fields are retained until explicitly edited. New defaults: 1/1/A.
Old-style pin shapes and size/opacity are local preferences, not cloud data.
Lightning toggle: reuse a bounded raster at 3x fit for smooth zoom; disable
for per-zoom PDF rerender and more detail at high zoom. Drawing source unchanged.
Quick text opens directly from verified page metadata; media requests coalesce
in a small memory-only cache (8 entries, 30 s, current session/project/version).
First image still requires server read. Reports always use fresh authorized
reads and check version. Two detail requests run concurrently; no new API calls
or stored image copies beyond normal existing behavior. Fast/print presets.
Classic report uses original table renderer geometry, bilingual headings,
marked plans, optional contractor statistics and ranking, sort/type/author.
Summary counts unspecified severity as B per legacy renderer and labels it.
Legacy metadata is shown where present; summaries use saved pin metadata.
Old language picker, automatic translation, Drive report upload and print
confirmation UI are not fully ported; reports still export through RC8 panel.
Tests: isolated real note and report renderers in Chromium; PDF generation,
contractor summary, version rejection, two concurrent reads, severity shapes;
RC6/7/8/8.1 and sync recovery Node tests passed. No live Vercel/Firebase or
physical phone timing measurements; no claim of measured speed improvement.
