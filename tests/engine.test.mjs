import test from 'node:test';
import assert from 'node:assert/strict';
import { ShanghaiIME } from '../src/engine/index.js';
import { segmentPinyin } from '../src/engine/syllable.js';

test('segmentPinyin splits continuous pinyin and respects apostrophes', () => {
  const s1 = segmentPinyin('wozhidao');
  assert.deepEqual(s1.syllables, ['wo', 'zhi', 'dao']);

  const s2 = segmentPinyin("jintian'wanshang");
  assert.deepEqual(s2.syllables, ['jin', 'tian', 'wan', 'shang']);

  const s3 = segmentPinyin('zhid');
  assert.deepEqual(s3.syllables, ['zhi', 'd']);
  assert.equal(s3.isPartialTail, true);

  const abbr = segmentPinyin('wzd');
  assert.equal(abbr.isAbbrFallback, true);
});

test('shanghai-priority mode ranks Shanghainese above Mandarin', () => {
  const ime = new ShanghaiIME({ mode: 'shanghai' });

  const nihao = ime.compose('nihao');
  assert.equal(nihao.candidates[0].text, '侬好');
  assert.equal(nihao.candidates[0].type, 'shanghai');
  assert.ok(nihao.candidates.some((c) => c.text === '你好' && c.type === 'mandarin'));

  const wozhidao = ime.compose('wozhidao');
  assert.equal(wozhidao.candidates[0].text, '我晓得');
  assert.ok(wozhidao.candidates.some((c) => c.text === '我知道' && c.type === 'mandarin'));

  const shenmeshihou = ime.compose('shenmeshihou');
  assert.equal(shenmeshihou.candidates[0].text, '啥辰光');
});

test('V2 sentence rewrite rules turn translationese into natural Shanghainese', () => {
  const ime = new ShanghaiIME({ mode: 'shanghai', enableRules: true });

  const ganma = ime.compose('niganmane');
  assert.equal(ganma.candidates[0].text, '侬做啥');
  assert.ok(ganma.debug.appliedRules.length > 0);

  const buxiangqu = ime.compose('wobuxiangqu');
  assert.equal(buxiangqu.candidates[0].text, '我覅去');
  assert.ok(buxiangqu.candidates.some((c) => c.text === '我勿想去'));

  const zaiganma = ime.compose('nizaiganma');
  assert.equal(zaiganma.candidates[0].text, '侬勒海做啥');

  const withoutRules = new ShanghaiIME({ mode: 'shanghai', enableRules: false });
  const rawGanma = withoutRules.compose('niganmane');
  assert.equal(rawGanma.candidates[0].text, '侬做啥呢');
});

test('mandarin-only mode and neutral modern words work cleanly', () => {
  const ime = new ShanghaiIME({ mode: 'mandarin' });
  const res = ime.compose('wozhidao');
  assert.equal(res.candidates[0].text, '我知道');
  assert.ok(res.candidates.every((c) => c.type === 'mandarin'));

  const shMode = new ShanghaiIME({ mode: 'shanghai' });
  const tech = shMode.compose('shurufadiannao');
  assert.equal(tech.candidates[0].text, '输入法电脑');
});

test('variants, loanwords, fuzzy pinyin, and initials abbreviation work', () => {
  const ime = new ShanghaiIME({ mode: 'shanghai', fuzzy: true, enableAbbr: true });

  const buyao = ime.compose('buyao');
  assert.equal(buyao.candidates[0].text, '覅');
  assert.ok(buyao.candidates.some((c) => c.text === '勿要'));

  const taxi = ime.compose('chuzuche');
  assert.equal(taxi.candidates[0].text, '差头');
  assert.ok(taxi.candidates.some((c) => c.text === '出租车'));

  const fuzzyInIng = ime.compose('bijing');
  assert.ok(fuzzyInIng.candidates.some((c) => c.text === '毕竟' || c.text === '北京'), 'in/ing fuzzy should stay active');
  const fuzzyEnEng = ime.compose('woseng');
  assert.ok(fuzzyEnEng.candidates.length > 0);
  // Confirm z/zh fuzzy is disabled (no noisy z->zh expansion)
  const noZhFuzzy = ime.compose('zidao');
  assert.ok(!noZhFuzzy.candidates.some((c) => c.text === '晓得'), 'z/zh fuzzy should be off');

  const abbr = ime.compose('wzd');
  assert.ok(abbr.candidates.some((c) => c.text === '我晓得'));
  assert.ok(abbr.candidates.some((c) => c.text === '我知道'));
});

test('partial commit trims consumed pinyin correctly with and without apostrophes', () => {
  const ime = new ShanghaiIME({ mode: 'shanghai' });
  const r1 = ime.compose('wozhidao');
  const woPrefix = r1.candidates.find((c) => c.text === '我' && c.consumedRawLen === 2);
  assert.ok(woPrefix, 'expected single-word prefix candidate for 我');
  const c1 = ime.commitCandidate(r1.cleaned, woPrefix);
  assert.equal(c1.text, '我');
  assert.equal(c1.remaining, 'zhidao');

  const r2 = ime.compose("wo'zhidao");
  const woPrefix2 = r2.candidates.find((c) => c.text === '我' && c.consumedRawLen === 2);
  const c2 = ime.commitCandidate(r2.cleaned, woPrefix2);
  assert.equal(c2.remaining, 'zhidao');
});

test('custom dictionary entries take effect immediately', () => {
  const ime = new ShanghaiIME({ mode: 'shanghai' });
  ime.addCustomEntry({ mandarin: '开心', word: '开心煞脱', wugniu: 'khe1 shin1 saq7 theq7', simple: 'kē xīn sā tē', weight: 100 });
  const res = ime.compose('kaixin');
  assert.equal(res.candidates[0].text, '开心煞脱');
});

test('open-source rime-ice (158k) + wugniu_zaonhe + yahwe_zaonhe dicts work cleanly', async () => {
  const fs = await import('node:fs');
  const mText = fs.readFileSync(new URL('../data/mandarin.tsv', import.meta.url), 'utf8');
  const wText = fs.readFileSync(new URL('../data/wugniu_chars.tsv', import.meta.url), 'utf8');
  const ycText = fs.readFileSync(new URL('../data/yahwe_chars.tsv', import.meta.url), 'utf8');
  const ywText = fs.readFileSync(new URL('../data/yahwe_words.tsv', import.meta.url), 'utf8');
  const bgText = fs.readFileSync(new URL('../data/bigram_lm.tsv', import.meta.url), 'utf8');

  const ime = new ShanghaiIME({ mode: 'shanghai', enableRules: true, fuzzy: true, enableAbbr: true });
  ime.loadOpenSourceDicts(mText, wText, ycText, ywText, bgText);

  const stats = ime.getStats();
  assert.ok(stats.bigramCount > 50000, `expected 50k+ bigrams, got ${stats.bigramCount}`);
  assert.ok(stats.mandarinCount > 100000, `expected 100k+ entries, got ${stats.mandarinCount}`);
  assert.ok(stats.wugniuCharCount > 5000, `expected 5k+ wugniu chars, got ${stats.wugniuCharCount}`);
  assert.ok(stats.yahweCharCount > 15000, `expected 15k+ yahwe chars, got ${stats.yahweCharCount}`);
  assert.ok(stats.yahweWordCount > 25000, `expected 25k+ yahwe words, got ${stats.yahweWordCount}`);

  // Verify authentic toneless Wu Association (yahwe) annotation (no digits, no q/x)
  const nh = ime.compose('nihao');
  assert.equal(nh.candidates[0].text, '侬好');
  assert.equal(nh.candidates[0].yahwe, 'non hau');
  assert.ok(!/[1-8qx]/.test(nh.candidates[0].yahwe));

  const wzdFull = ime.compose('wozhidao');
  assert.equal(wzdFull.candidates[0].text, '我晓得');
  assert.ok(wzdFull.candidates[0].yahwe.includes('shiau teh'));
  assert.ok(!/[1-8qx]/.test(wzdFull.candidates[0].yahwe));

  const chuzuche = ime.compose('chuzuche');
  assert.equal(chuzuche.candidates[0].text, '差头');
  assert.equal(chuzuche.candidates[0].yahwe, 'tsha deu');

  // Regression: jiarushuo MUST NOT produce 家软讲, AND offers 假使讲[沪] + 假如说[普]
  const jrsFull = ime.compose('jiarushuo');
  assert.ok(!jrsFull.candidates.some((c) => c.text.includes('软')), 'should never match ru->软 in middle');
  assert.ok(jrsFull.candidates.some((c) => c.text === '假如说'), 'should include 假如说');
  assert.ok(jrsFull.candidates.some((c) => c.text === '假使讲' && c.type === 'shanghai'), 'should include 假使讲[沪]');

  // Concept synset coverage: synonyms like 倘若/若是/假若/要是/假使 all surface 假使[沪] without duplicates
  for (const q of ['jiashi', 'ruguo', 'yaoshi', 'tangruo', 'ruoshi']) {
    const r = ime.compose(q);
    assert.equal(r.candidates[0].text, '假使', `${q} should rank 假使 first, got ${r.candidates[0]?.text}`);
    assert.equal(r.candidates[0].type, 'shanghai');
    const dupCount = r.candidates.filter((c) => c.text === '假使' && c.consumedRawLen === r.cleaned.length).length;
    assert.equal(dupCount, 1, `${q} should not emit duplicate 假使 candidates`);
  }
  // Synset examples for other concepts: 摸鱼->捣浆糊, 社死->坍台, 闲聊->轧山河, 冲凉->汏浴
  assert.equal(ime.compose('moyu').candidates[0].text, '捣浆糊');
  assert.equal(ime.compose('shesi').candidates[0].text, '坍台');
  assert.equal(ime.compose('xianliao').candidates[0].text, '轧山河');
  assert.equal(ime.compose('chongliang').candidates[0].text, '汏浴');
  // Auto-synced direct-input Shanghainese variants work (e.g. 谈山海, 长生果, 压岁钿, 风台)
  assert.equal(ime.compose('tanshanhai').candidates[0].text, '谈山海');
  assert.equal(ime.compose('changshengguo').candidates[0].text, '长生果');
  assert.equal(ime.compose('fengtai').candidates[0].text, '风台');
  const jiaru = ime.compose('jiaru');
  assert.ok(jiaru.candidates.slice(0, 4).some((c) => c.text === '假使' && c.type === 'shanghai'), `jiaru should surface 假使 near top: ${jiaru.candidates.slice(0, 5).map((c) => c.text).join(',')}`);
  assert.ok(jiaru.candidates.slice(0, 4).some((c) => c.text === '加入'), 'jiaru should still keep 加入');

  // Initials & mixed abbreviations
  const jrs = ime.compose('jrs');
  assert.ok(jrs.candidates.some((c) => c.text === '假如说'), `jrs got: ${jrs.candidates.slice(0, 6).map((c) => c.text).join(',')}`);

  const nih = ime.compose('nih');
  assert.ok(!nih.candidates[0].text.includes('h'), `nih #1 should not leak raw letter: ${nih.candidates[0].text}`);
  assert.ok(nih.candidates.some((c) => c.text === '侬好'), `nih got: ${nih.candidates.slice(0, 6).map((c) => c.text).join(',')}`);
  assert.ok(nih.candidates.some((c) => c.text === '你好'));

  // Context safety: formal compounds with 的 should NOT become 个 inside abbr hits
  const wzdAbbr = ime.compose('wzd');
  assert.ok(wzdAbbr.candidates.some((c) => c.text === '我晓得'));
  assert.ok(!wzdAbbr.candidates.some((c) => c.text === '未知个' || c.text === '物质个' || c.text === '位置个'), `wzd should protect formal 的: ${wzdAbbr.candidates.map((c) => c.text).join(',')}`);

  const bzd = ime.compose('bzd');
  assert.ok(bzd.candidates.some((c) => c.text === '勿晓得'));
  assert.ok(!bzd.candidates.some((c) => c.text === '爆炸个'), `bzd should protect 爆炸的`);

  const jinwan = ime.compose('jinwan');
  assert.equal(jinwan.candidates[0].text, '今朝夜里');

  // Curated mapping count > 1,000 and associations work
  assert.ok(stats.shanghaiMapCount >= 1000, `expected 1000+ mappings, got ${stats.shanghaiMapCount}`);
  const assoc = ime.getAssociations('侬');
  assert.ok(assoc.some((a) => a.text === '好' || a.text === '做啥'));

  // Everyday sentence sanity
  const wzd = ime.compose('wozhidao');
  assert.equal(wzd.candidates[0].text, '我晓得');

  const niganmane = ime.compose('niganmane');
  assert.equal(niganmane.candidates[0].text, '侬做啥');

  // Everyday Mandarin words absent from compact demo
  const pingguo = ime.compose('xihuanpingguoshouji');
  assert.ok(pingguo.candidates.some((c) => c.text.includes('苹果手机')));

  // Regression: kanqiu should always rank 看球 first
  const kanqiu = ime.compose('kanqiu');
  assert.equal(kanqiu.candidates[0].text, '看球');

  // Mixed Mandarin + Shanghainese-in-Mandarin-Pinyin (沪词混打)
  const chatoufa = ime.compose('womenyaolachatoufa');
  assert.equal(chatoufa.candidates[0].text, '阿拉要拉差头伐');

  const yilaBaixiang = ime.compose('yilajinzhaoqubaixiang');
  assert.equal(yilaBaixiang.candidates[0].text, '伊拉今朝去白相');

  const nongXiaodeFa = ime.compose('nongxiaodefa');
  assert.equal(nongXiaodeFa.candidates[0].text, '侬晓得伐');

  const chatou = ime.compose('chatou');
  assert.equal(chatou.candidates[0].text, '差头');
  assert.ok(!chatou.candidates.slice(0, 3).some((c) => c.text === '揩'), 'chatou should not rank fuzzy 揩 near top');

  const yila = ime.compose('yila');
  assert.equal(yila.candidates[0].text, '伊拉');

  // Shanghai Shenhua vocabulary pack works seamlessly in Mandarin & Shanghainese modes
  assert.equal(ime.compose('shenhuashiguanjun').candidates[0].text, '申花是冠军');
  assert.equal(ime.compose('bukuangbufangbushenhua').candidates[0].text, '不狂不放不申花');
  assert.equal(ime.compose('qubawanrenkanqiu').candidates[0].text, '去八万人看球');
  assert.equal(ime.compose('hongkouzuqiuchang').candidates[0].text, '虹口足球场');
  assert.equal(ime.compose('siluciji').candidates[0].text, '斯卢茨基');
  assert.equal(ime.compose('zhuchenjie').candidates[0].text, '朱辰杰');
  assert.equal(ime.compose('jiangshenglong').candidates[0].text, '蒋圣龙');
  assert.equal(ime.compose('texiela').candidates[0].text, '特谢拉');
  assert.equal(ime.compose('mozi').candidates[0].text, '模子');
  assert.equal(ime.compose('lanmo').candidates[0].text, '蓝魔');

  // Pure Mandarin & Shenhua words also carry authentic Shanghainese yahwe readings
  const kqFull = ime.compose('kanqiu');
  assert.equal(kqFull.candidates[0].text, '看球');
  assert.equal(kqFull.candidates[0].yahwe, 'khoe jieu');

  const shgj = ime.compose('shenhuashiguanjun');
  assert.equal(shgj.candidates[0].text, '申花是冠军');
  assert.equal(shgj.candidates[0].yahwe, 'sen ho zy kuoe ciun');

  const jsl = ime.compose('jiangshenglong');
  assert.equal(jsl.candidates[0].yahwe, 'tsian sen lon');

  const wx = ime.compose('wuxi');
  assert.equal(wx.candidates[0].yahwe, 'ng shi');

  // Ruby pairs align 1-to-1 with characters
  const pairs = ime.mapper.annotateYahwePairs('申花是冠军');
  assert.equal(pairs.length, 5);
  assert.equal(pairs[0].ch, '申');
  assert.equal(pairs[0].py, 'sen');

  // Regression: budaraoputonghuashuru -> 勿打扰普通话输入 / 不打扰普通话输入 (NOT 勿大绕...)
  const bdr = ime.compose('budaraoputonghuashuru');
  assert.equal(bdr.candidates[0].text, '勿打扰普通闲话输入');
  assert.equal(bdr.candidates[1].text, '不打扰普通话输入');
  const bdrPairs = ime.mapper.annotateYahwePairs('不打扰普通话输入');
  assert.ok(bdrPairs.every((p) => Boolean(p.py)), `all chars should have yahwe reading: ${JSON.stringify(bdrPairs)}`);

  // Function word 在 -> 勒 (place) vs 勒海 (progressive verb), even when merged as 我在/他在
  assert.equal(ime.compose('wozaikanqiu').candidates[0].text, '我勒海看球');
  assert.equal(ime.compose('wozaixujiahui').candidates[0].text, '我勒徐家汇');
  assert.equal(ime.compose('tazaishanghai').candidates[0].text, '伊勒上海');
  assert.equal(ime.compose('wozaidengni').candidates[0].text, '我勒海等侬');
  assert.equal(ime.compose('tazaizuoshenme').candidates[0].text, '伊勒海做啥');
  assert.equal(ime.compose('wozaigongsi').candidates[0].text, '我勒公司');
  assert.equal(ime.compose('womenzaixuexiao').candidates[0].text, '阿拉勒学堂');
  assert.equal(ime.compose('wodouzhidao').candidates[0].text, '我侪晓得');

  // Shanghai places, malls, and schools vocabulary
  assert.equal(ime.compose('qiantantaiguli').candidates[0].text, '前滩太古里');
  assert.equal(ime.compose('xingyetaiguhui').candidates[0].text, '兴业太古汇');
  assert.equal(ime.compose("jing'anjializhongxin").candidates[0].text, '静安嘉里中心');
  assert.equal(ime.compose('fudandaxue').candidates[0].text, '复旦大学');
  // Shanghainese 二 reading preference: lian (两) in 华师大二附中/二号线/二幺幺, nyi in 第二/十二
  assert.equal(ime.compose('huashidaerfuzhong').candidates[0].yahwe, 'ho sy da lian vu tson');
  assert.equal(ime.compose('erhaoxian').candidates[0].yahwe, 'lian ghau sie');
  assert.equal(ime.compose('eryaoyao').candidates[0].yahwe, 'lian yau yau');
  assert.equal(ime.mapper.annotateYahwe('二'), 'nyi');
  assert.equal(ime.mapper.annotateYahwe('第二'), 'di nyi');
  assert.equal(ime.mapper.annotateYahwe('十二'), 'zeh nyi');

  // Regressions from 20-sentence raw stress test:
  // 1. UTF-16 surrogate pair 豪𢶀 must NOT corrupt into replacement char
  const mashang = ime.compose('woganjindachuzuche');
  assert.ok(!mashang.candidates[0].yahwe.includes('\uFFFD'), `surrogate pair corrupted: ${mashang.candidates[0].yahwe}`);
  assert.equal(ime.mapper.annotateYahwe('豪𢶀'), 'ghau sau');
  // 2. 八万人 keeps colloquial vae inside longer sentences
  const bwrSent = ime.compose('womenqubawanrenkanshenhua');
  assert.ok(bwrSent.candidates[0].yahwe.includes('paeh vae nyin'), `expected paeh vae nyin, got: ${bwrSent.candidates[0].yahwe}`);
  // 3. Clock time 一点 stays 一点 (not 一眼)
  const shiyidian = ime.compose('yijingwanshangshiyidianduole');
  assert.ok(!shiyidian.candidates[0].text.includes('一眼'), `clock time wrongly became 一眼: ${shiyidian.candidates[0].text}`);
  // 4. Function-word phrases
  assert.ok(ime.compose('haojiumei').candidates[0].text.includes('好久呒没'));
  assert.ok(ime.compose('yizhizai').candidates[0].text.includes('一直勒海'));

  // Arbitrary mixed full-pinyin + initials (任意混拼)
  assert.equal(ime.compose('shijs').candidates[0].text, '实际上');
  assert.ok(ime.compose('birs').candidates.slice(0, 4).some((c) => c.text === '比如说'));
  assert.ok(ime.compose('jintzhongw').candidates.slice(0, 5).some((c) => c.text === '今朝中浪' || c.text === '今天中午'));
  assert.equal(ime.compose('mingtwansh').candidates[0].text, '明朝夜里');
  assert.equal(ime.compose('shhsguanj').candidates[0].text, '申花是冠军');
  assert.equal(ime.compose('xujiah').candidates[0].text, '徐家汇');
  assert.equal(ime.compose('wozhid').candidates[0].text, '我晓得');

  // Fixed renao segmentation: 超级热闹 -> 交关闹猛 (not 人傲!)
  assert.equal(ime.compose('chaojirenao').candidates[0].text, '交关闹猛');
  assert.equal(ime.compose('qibaozhongxue').candidates[0].text, '七宝中学');
  assert.equal(ime.compose('guangmingcun').candidates[0].text, '光明邨');

  // Separable verb-object compounds (离合词): infix inside 洗…澡, 睡…觉, 理…发, 说…话, 打…车, etc.
  assert.equal(ime.rewriter.rewrite('我先洗了个澡').text, '我先汏了个浴');
  assert.equal(ime.rewriter.rewrite('洗完澡').text, '汏完浴');
  assert.equal(ime.rewriter.rewrite('洗过澡').text, '汏过浴');
  assert.equal(ime.rewriter.rewrite('洗了个脸').text, '汏了个面');
  assert.equal(ime.rewriter.rewrite('睡了个觉').text, '困了个觉');
  assert.equal(ime.rewriter.rewrite('睡不着觉').text, '困勿着觉');
  assert.equal(ime.rewriter.rewrite('理了个发').text, '剃了个头');
  assert.equal(ime.rewriter.rewrite('摔了一跤').text, '跌了一跤');
  assert.equal(ime.rewriter.rewrite('穿了件衣服').text, '着了件衣裳');
  assert.equal(ime.rewriter.rewrite('说了两句话').text, '讲了两句闲话');
  assert.equal(ime.rewriter.rewrite('打了一辆车').text, '拉了一部差头');
  assert.equal(ime.rewriter.rewrite('打了个车').text, '拉了部差头');
  assert.equal(ime.rewriter.rewrite('散了个步').text, '荡了趟马路');
  assert.equal(ime.rewriter.rewrite('吵了一架').text, '相骂了一顿');
  assert.equal(ime.rewriter.rewrite('打了一架').text, '相打了一顿');

  // End-to-end raw pinyin separable verbs
  assert.equal(ime.compose('xilegezao').candidates[0].text, '汏了个浴');
  assert.equal(ime.compose('xiwanzao').candidates[0].text, '汏完浴');
  assert.equal(ime.compose('shuilegejiao').candidates[0].text, '困了个觉');
  assert.equal(ime.compose('shuoleliangjuhua').candidates[0].text, '讲了两句闲话');
  assert.equal(ime.compose('dalegeche').candidates[0].text, '拉了部差头');
  assert.equal(ime.compose('shuaileyijiao').candidates[0].text, '跌了一跤');

  // Merged pronoun + function-word phrases (我和你, 和你, 和他, 给你, 把我, etc.)
  assert.equal(ime.compose('woheni').candidates[0].text, '我搭侬');
  assert.equal(ime.compose('woheta').candidates[0].text, '我搭伊');
  assert.equal(ime.compose('nihewo').candidates[0].text, '侬搭我');
  assert.equal(ime.compose('heni').candidates[0].text, '搭侬');
  assert.equal(ime.compose('heta').candidates[0].text, '搭伊');
  assert.equal(ime.compose('geita').candidates[0].text, '拨伊');

  // Degree adverb 很 -> 交关 inside whole sentences & merged words (except 好得很)
  assert.equal(ime.compose('wohenmanyi').candidates[0].text, '我交关满意');
  assert.equal(ime.compose('henmanyi').candidates[0].text, '交关满意');
  const henCands = ime.compose('hen').candidates;
  assert.equal(henCands[0].text, '交关');
  assert.ok(henCands.some((c) => c.text === '相当' && c.type === 'variant'), 'hen should offer 相当 as a variant');

  // Classic everyday Shanghainese noun conversions
  assert.equal(ime.compose('qiezi').candidates[0].text, '落苏');
  assert.equal(ime.compose('dabaie').candidates[0].text, '白乌龟');
  assert.equal(ime.compose('laoshu').candidates[0].text, '老虫');
  assert.equal(ime.compose('qingwa').candidates[0].text, '田鸡');
  assert.equal(ime.compose('laihama').candidates[0].text, '癞团');
  assert.equal(ime.compose('qiuyi').candidates[0].text, '棉毛衫');
  assert.equal(ime.compose('qiuku').candidates[0].text, '棉毛裤');
  assert.equal(ime.compose('etou').candidates[0].text, '额角头');
  assert.equal(ime.mapper.mapTokens([{ word: '淤青' }]).shanghaiText, '乌青');
  assert.equal(ime.compose('xiaolongbao').candidates[0].text, '小笼馒头');

  // Sentence-final 吗 -> 伐 inside merged sentences (while protecting 干吗 / 吗啡)
  assert.equal(ime.mapper.mapTokens([{ word: '不是吗' }]).shanghaiText, '勿是伐');
  assert.equal(ime.mapper.mapTokens([{ word: '爱我吗' }]).shanghaiText, '爱我伐');
  assert.equal(ime.mapper.mapTokens([{ word: '安全吗' }]).shanghaiText, '安全伐');
  assert.equal(ime.mapper.mapTokens([{ word: '干吗' }]).shanghaiText, '干吗');
  assert.equal(ime.mapper.mapTokens([{ word: '吗啡' }]).shanghaiText, '吗啡');

  // X话 -> X闲话 & 可以 -> 会得 variant
  assert.equal(ime.mapper.mapTokens([{ word: '苏州话' }]).shanghaiText, '苏州闲话');
  assert.equal(ime.mapper.mapTokens([{ word: '普通话' }]).shanghaiText, '普通闲话');
  assert.equal(ime.mapper.mapTokens([{ word: '广东话' }]).shanghaiText, '广东闲话');
  assert.ok(ime.compose('keyi').candidates.some((c) => c.text === '会得' && c.type === 'variant'));

  // 和/跟 -> 搭 before pronouns inside whole-sentence tokens
  assert.equal(ime.mapper.mapTokens([{ word: '你们要和我们一起吗' }]).shanghaiText, '倷要搭阿拉一道伐');
  assert.equal(ime.mapper.mapTokens([{ word: '你们要跟我们一起吗' }]).shanghaiText, '倷要搭阿拉一道伐');
  assert.equal(ime.mapper.mapTokens([{ word: '和平' }]).shanghaiText, '和平');

  // Turning off 沪词混打 disables native overlay cleanly
  ime.setOptions({ enableMixedShInput: false });
  const offYila = ime.compose('yila');
  assert.notEqual(offYila.candidates[0].text, '伊拉');
});
