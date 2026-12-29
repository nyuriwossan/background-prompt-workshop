"""
背景スチル一括生成（v3.0）の画面の通しテスト。スマートフォン幅が中心。

  npm run build:pages
  （gh-pages/ を /background-prompt-workshop/ で配信した状態で）
  python3 tests/e2e/stills-smoke.py http://localhost:8765/background-prompt-workshop/ [スクリーンショット保存先]
"""
import json, pathlib, sys
from playwright.sync_api import sync_playwright

URL = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:8765/background-prompt-workshop/"
OUT = pathlib.Path(sys.argv[2]) if len(sys.argv) > 2 else pathlib.Path("e2e-shots")
OUT.mkdir(parents=True, exist_ok=True)
failures = []
def check(cond, message):
    print(("ok   " if cond else "FAIL ") + message)
    if not cond: failures.append(message)

with sync_playwright() as p:
    browser = p.chromium.launch()
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, accept_downloads=True)
    ctx.grant_permissions(["clipboard-read", "clipboard-write"])
    page = ctx.new_page(); errors, requests = [], []
    page.on("pageerror", lambda e: errors.append(str(e))); page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    page.on("request", lambda r: requests.append(r.url))
    page.goto(URL); page.wait_for_selector(".output-card")
    check(not any("dictionary" in r for r in requests), "辞書は、第3モードを開くまで読み込まない")
    # 既存モードの設計を1つ変えておく
    page.get_by_role("searchbox", name="場所を検索").fill("海中"); page.locator(".search-results .chip").first.tap()
    before = page.locator(".output-card .prompt-box p").first.inner_text(); draft = page.evaluate("localStorage.getItem('background_prompt_workshop_draft_v1')")

    def overflow(): return page.evaluate("document.documentElement.scrollWidth - innerWidth")
    def count(): return page.locator(".dock-count strong").inner_text()
    chip = lambda text, scope="": page.locator(f"{scope} .check-chip", has_text=text).first
    step = lambda n: page.locator(".stills-mode section.step").nth(n - 1)

    page.get_by_role("button", name="背景スチル一括生成").tap(); page.wait_for_selector(".stills-mode")
    check(count() == "0件", "最初は0件"); check(overflow() <= 0, "横はみ出しなし（最初）"); page.screenshot(path=str(OUT / "s1-start.png"))

    # 1回のタップで決まる
    chips = step(2).locator(".facility-picker .check-chip"); names = [chips.nth(i).inner_text() for i in range(6)]
    for i in range(3): chips.nth(i).tap()
    check([chips.nth(i).locator("input").is_checked() for i in range(4)] == [True, True, True, False], "施設は1回のタップで選べる")
    check([chips.nth(i).inner_text() for i in range(6)] == names, "選んでも一覧の並びが変わらない"); check(count() == "3件", "3施設 × 指定なし × 指定なし = 3件")
    for i in range(3): chips.nth(i).tap()
    check(count() == "0件", "外すと0件"); check("外した施設（3か所" in step(2).inner_text(), "外した施設の設定が残る")
    while step(2).locator(".resting-list > div").count():
        if not step(2).locator(".resting-list").is_visible(): step(2).locator("summary", has_text="外した施設").tap()
        step(2).locator(".resting-list button", has_text="消す").first.tap()

    search = page.get_by_role("searchbox", name="施設を検索")
    for q, label in [("らいぶはうす", "ライブハウス"), ("書斎", "書斎"), ("住宅街", "住宅街")]:
        search.fill(q); hit = step(2).locator(".facility-picker .check-chip").filter(has_text=label).first; hit.tap()
    search.fill("")
    check(page.locator(".facility-tabs button").count() == 3, "検索から3施設を選べた")
    chip("雨", "").tap(); chip("晴れ", "").tap()
    for t in ["夕方", "夜"]: step(4).locator(".check-chip").filter(has=page.get_by_text(t, exact=True)).tap()
    check(count() == "9件", f"ライブハウス1 + 書斎4 + 住宅街4 = 9件（{count()}）")
    check("統合3" in page.locator(".output-step p").inner_text(), "統合した数が出る"); check("→ 生成9件" in page.locator(".output-step p").inner_text(), "候補→生成の表示")
    page.screenshot(path=str(OUT / "s2-selected.png"), full_page=True)

    # 施設の設定
    tab = page.locator(".facility-tabs button", has_text="ライブハウス"); tab.tap(); panel = page.locator("#facility-panel")
    check("窓がない" in panel.inner_text(), "窓がない理由を表示"); page.wait_for_timeout(200); page.screenshot(path=str(OUT / "s3-panel.png"), full_page=True)
    panel.locator(".chip", has_text="窓あり").first.tap(); check(count() == "12件", "窓ありにすると、天気・時間帯が反映されて12件")
    panel.locator(".chip", has_text="おまかせ").tap()
    s = panel.get_by_role("searchbox"); s.fill("大きな窓"); panel.locator(".check-chip", has_text="大きな窓").last.tap()
    check(count() == "12件" and "もとは窓のない施設" in panel.inner_text(), "窓の配置物を足しても反映される"); s.fill("")
    panel.locator(".chip", has_text="窓なし").last.tap(); check("窓の配置物を外す" in panel.inner_text(), "食い違いを知らせる")
    panel.get_by_role("button", name="窓の配置物を外す").tap(); check(count() == "9件", "窓の配置物を外すと9件に戻る")
    page.locator(".toast button", has_text="元に戻す").tap(); check(count() == "12件", "元に戻せる")
    panel.get_by_role("button", name="窓の配置物を外す").tap()
    panel.get_by_role("button", name="複製する").tap(); check(page.locator(".facility-tabs button").count() == 4 and "ライブハウス2" in page.locator(".facility-tabs").inner_text(), "複製すると名前に2が付く")
    panel.get_by_label("タイトルに使う名前").fill("地下のステージ"); check("地下のステージ" in page.locator(".facility-tabs").inner_text(), "名前を変えられる")
    panel.get_by_role("button", name="設定ごと消す").tap(); check(page.locator(".facility-tabs button").count() == 3, "複製を消せる"); check(overflow() <= 0, "横はみ出しなし（設定）")

    # 世界観
    world = page.locator(".step select").first
    world.select_option(label="江戸町人"); check("この世界観に合う施設" in step(2).inner_text(), "合う施設が先に並ぶ"); page.screenshot(path=str(OUT / "s4-world.png"), full_page=True)
    world.select_option(label="指定なし")

    # 結果
    page.get_by_role("button", name="結果を見る").tap(); page.wait_for_timeout(700)
    group = page.locator(".result-group", has_text="書斎"); group.locator("> summary").tap()
    row = group.locator(".result-row").first; row.locator("summary").tap(); page.wait_for_timeout(100)
    text = row.locator(".prompt-box p").first.inner_text(); check("outside the window" in text or "through" in text, "屋内の天気は窓越し"); page.screenshot(path=str(OUT / "s5-results.png"))
    row.get_by_role("button", name="英文をコピー").first.tap(); page.wait_for_timeout(100); check(page.evaluate("navigator.clipboard.readText()") == text, "1件の英文をコピー")
    group.locator(".result-row").nth(1).locator(".row-check").tap(); check(count() == "8件", "1件だけ外せる"); check("除外1" in page.locator(".output-step p").inner_text(), "除外の数が出る")
    group.locator("button", has_text="全部外す").tap(); check(count() == "5件", "施設ごと外せる"); group.locator("button", has_text="全部入れる").tap(); check(count() == "9件", "施設ごと戻せる")
    row = group.locator(".result-row").first; row.get_by_role("button", name="タイトルを直す").tap()
    long = "二十字を超えてしまうとても長い書斎のタイトルです"; row.get_by_label("タイトルを編集").fill(long)
    check("20字超過" in row.inner_text() and row.locator(".row-title").inner_text() == long, "20字を超えても勝手に縮めず、知らせる"); check("直しが必要なものは1件" in page.locator(".title-summary").inner_text(), "有効なタイトルと区別して数える")
    row.get_by_label("タイトルを編集").fill(group.locator(".row-title").nth(1).inner_text()); check(row.locator(".badge.bad").count() == 0, "自動の側が番号を付けて重複を避ける")
    page.screenshot(path=str(OUT / "s6-title.png")); row.get_by_label("タイトルを編集").fill("手で付けた書斎")
    page.locator(".output-tabs button", has_text="短縮版").tap(); short = row.locator(".prompt-box p").first.inner_text(); check(20 < len(short) < len(text), "短縮版に切り替わる")
    check(row.locator(".row-actions button").first.inner_text() == "英文をコピー", "個別の英文コピーが先頭"); check(not page.get_by_role("button", name="CSVで書き出す").is_visible(), "まとめて使う機能は、閉じた状態で置く")
    page.locator("summary", has_text="まとめて使う").tap(); page.get_by_role("button", name="全文コピー").tap(); page.wait_for_timeout(150); allText = page.evaluate("navigator.clipboard.readText()"); check(allText.count("■ ") == 9 and "手で付けた書斎" in allText, "9件をまとめてコピー")
    for name, model in [("PIXAI", "タグ系モデル"), ("NovelAI", None)]:
        page.locator(".output-settings .chip", has_text=name).tap()
        if model: page.locator(".output-settings .chip", has_text=model).tap()
        check(row.locator(".prompt-box p").first.inner_text().startswith("no humans, scenery") and row.locator(".prompt-box.negative").count() == 1, f"{name}：タグとネガティブが出る {row.locator('.prompt-box').all_inner_texts()}")
    with page.expect_download() as d: page.get_by_role("button", name="CSVで書き出す").tap()
    csv = pathlib.Path(d.value.path()).read_bytes().decode("utf-8"); check(csv.startswith("\ufeff") and csv.count("\r\n") == 10 and "手で付けた書斎" in csv and d.value.suggested_filename == "background-stills.csv", "CSVに9件＋見出し")
    with page.expect_download() as d: page.get_by_role("button", name="JSONで書き出す").tap()
    saved = pathlib.Path(d.value.path()).read_text(); jsonPath = OUT / "stills.json"; jsonPath.write_text(saved); check(overflow() <= 0, "横はみ出しなし（結果）")

    # 保存・再読込・モードの行き来
    stored = lambda: json.loads(page.evaluate("localStorage.getItem('background_prompt_workshop_stills_v1')")); kept = stored()
    page.reload(); page.wait_for_selector(".stills-mode"); check(stored() == kept and count() == "9件", "読み込み直しても、同じモード・同じ内容で開く")
    check(json.loads(saved)["state"] == kept, "JSONは保存内容と同じ")
    page.get_by_role("button", name="空間背景").tap(); check(page.locator(".output-card .prompt-box p").first.inner_text() == before, "空間背景の設計はそのまま"); check(page.evaluate("localStorage.getItem('background_prompt_workshop_draft_v1')") == draft, "既存モードの保存データに変化なし")
    page.locator("input[type=file]").set_input_files(str(jsonPath)); page.wait_for_selector(".toast"); check("背景スチル一括生成" in page.locator(".toast").inner_text(), "空間背景に読み込むと、どのモード用かを知らせる")
    page.get_by_role("button", name="シンプル背景").tap(); page.get_by_role("button", name="背景スチル一括生成").tap(); check(count() == "9件", "戻っても選択が残る")
    page.locator("summary", has_text="全施設に共通").tap(); page.get_by_role("button", name="最初からやり直す").tap(); check(count() == "0件", "やり直すと0件")
    page.locator(".stills-mode input[type=file]").set_input_files(str(jsonPath)); page.wait_for_timeout(200); check(count() == "9件" and stored() == kept, "JSONから元に戻る")

    # 大量
    big = {**kept}
    ids = [f["id"] for f in json.loads((pathlib.Path(__file__).parents[2] / "app/lib/stills/dictionary.json").read_text())["facilities"] if f["space"] == "outdoor"][:30]
    big["items"] = [{"uid": f"i{i+1}", "facilityId": f, "name": "", "active": True, "objects": None, "opening": "auto"} for i, f in enumerate(ids)]
    big.update(weather=["", "clear", "cloudy", "rain", "snow", "storm"], times=["", "dawn", "morning", "day", "sunset", "dusk", "night"], excluded=[], titles={})
    page.evaluate("s => localStorage.setItem('background_prompt_workshop_stills_v1', s)", json.dumps(big)); page.reload(); page.wait_for_selector(".stills-mode"); check(count() == "1260件", "30施設×6×7 = 1260件")
    cdp = ctx.new_cdp_session(page); cdp.send("Emulation.setCPUThrottlingRate", {"rate": 4})
    ms = page.evaluate("""async () => { const el=[...document.querySelectorAll('.stills-mode section.step')][3].querySelectorAll('input[type=checkbox]')[3]; const t=performance.now(); el.click(); await new Promise(r=>requestAnimationFrame(()=>setTimeout(r,0))); return performance.now()-t; }""")
    check(count() == "1080件" and ms < 250, f"1260件での選択→反映 {ms:.0f}ms（CPUを4分の1に落とした状態）"); cdp.send("Emulation.setCPUThrottlingRate", {"rate": 1})
    check(not errors, f"エラーなし {errors[:3]}"); outside = [r for r in requests if not r.startswith(URL.split("/background-prompt")[0]) and not r.startswith(("data:", "blob:"))]; check(not outside, f"外部への通信なし {outside[:2]}")
    ctx.close()

    # 通信が切れたとき
    ctx = browser.new_context(viewport={"width": 390, "height": 844}); page = ctx.new_page(); page.route("**/dictionary-*.js", lambda r: r.abort()); page.goto(URL); page.get_by_role("button", name="背景スチル一括生成").click(); page.wait_for_selector(".stills-status[role=alert]"); check(page.get_by_role("button", name="もう一度読み込む").is_visible(), "辞書を読めないとき、理由と読み直しを出す"); ctx.close()
    ctx = browser.new_context(viewport={"width": 1280, "height": 860}); page = ctx.new_page(); page.goto(URL); page.evaluate("s => {localStorage.setItem('background_prompt_workshop_stills_v1', s);localStorage.setItem('background_prompt_workshop_app_mode_v1','stills')}", json.dumps(kept)); page.reload(); page.wait_for_selector(".result-group"); check(page.evaluate("document.documentElement.scrollWidth - innerWidth") <= 0, "PC幅で横はみ出しなし"); page.screenshot(path=str(OUT / "s7-desktop.png")); ctx.close()
    ctx = browser.new_context(viewport={"width": 320, "height": 640}); page = ctx.new_page(); page.goto(URL); page.evaluate("s => {localStorage.setItem('background_prompt_workshop_stills_v1', s);localStorage.setItem('background_prompt_workshop_app_mode_v1','stills')}", json.dumps(kept)); page.reload(); page.wait_for_selector(".result-group"); check(page.evaluate("document.documentElement.scrollWidth - innerWidth") <= 0, "320px幅で横はみ出しなし"); ctx.close()
    browser.close()
print(f"\n{'失敗 ' + str(len(failures)) + '件' if failures else 'すべて成功'}"); sys.exit(bool(failures))
