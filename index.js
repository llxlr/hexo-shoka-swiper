'use strict'
// 全局声明插件名称、版本
const name = 'shoka_swiper'
const version = require('./package.json').version
const cdn = 'https://cdn.jsdelivr.net/npm/hexo-shoka-swiper@'+version
// 全局声明依赖
const path = require('path')
const nunjucks = require('nunjucks')
const fs = require('hexo-fs')
const urlFor = require('hexo-util').url_for.bind(hexo)

const nunjucksDate = require('nunjucks-date');
const moment = require('moment');
// Nunjucks添加date过滤器
let env = new nunjucks.Environment();
nunjucksDate.setDefaultFormat('YYYY-MM-DD');
nunjucksDate.install(env);

function getSwiperConfig() {
    const themeConfig = (hexo.theme.config && hexo.theme.config.swiper) || {};
    const siteConfig = hexo.config.swiper || {};
    return Object.assign({}, themeConfig, siteConfig);
}

function jsValue(value) {
    return JSON.stringify(value)
        .replace(/\u2028/g, '\\u2028')
        .replace(/\u2029/g, '\\u2029');
}

hexo.extend.filter.register('after_generate', () => {
    // 获取所有文章
    let posts_list = hexo.locals.get('posts').data.slice();
    // hexo-hide-posts 0.4.x 会把隐藏文章从 posts 中移出，单独放入 hidden_posts，
    // 这里将其合并回来，使得设置过 swiper_index 的隐藏文章也能进入轮播。
    const hidden_posts = hexo.locals.get('hidden_posts');
    if (hidden_posts && hidden_posts.data && hidden_posts.data.length) {
      const postIds = new Set(posts_list.map(item => item._id));
      posts_list = posts_list.concat(hidden_posts.data.filter(item => !postIds.has(item._id)));
    }
    let swiper_list = [];
    const image_server = hexo.config.image_server || hexo.theme.config.image_server || '';
    // 若文章的front_matter内设置了index和描述，则将其放到swiper_list内
    for (let item of posts_list) {
      if (item.swiper_index) {
        item.date = moment(item.date);
        item.updated = moment(item.updated);
        item.cover = item.cover ? urlFor(item.cover) : image_server + '?' + Math.floor(Math.random() * 999999) || cdn + '/images/loading.gif';
        // 视频卡片：解析封面图路径
        item.swiper_video_poster = item.swiper_video_poster ? urlFor(item.swiper_video_poster) : '';
        swiper_list.push(item);
      }
    }
    // 对swiper_list进行处理，使其按照index大小进行排序
    function sortNumber(a, b) {
      return a.swiper_index - b.swiper_index
    }
    swiper_list = swiper_list.sort(sortNumber);
    // 排序反转，使得数字越大越靠前
    swiper_list = swiper_list.reverse();

    // 首先获取整体的配置项名称
    const config = getSwiperConfig();
    // 如果配置开启
    if (!config.enable) return;
    const exclude = Array.isArray(config.exclude)
      ? config.exclude.filter(Boolean)
      : String(config.exclude || '').split(',').map(item => item.trim()).filter(Boolean);
    const layout = config.layout || {};
    const layoutIndex = Math.max(0, parseInt(layout.index, 10) || 0);
    // 集体声明配置项
    const data = {
      enable_page: config.enable_page ? config.enable_page : 'all',
      exclude: exclude,
      timemode: config.timemode ? config.timemode : 'date',
      layout_type: layout.type ? layout.type : 'id',
      layout_name: layout.name ? layout.name : 'main',
      layout_index: layoutIndex,
      error_img: config.error_img ? urlFor(config.error_img) : cdn + '/images/loading.gif',
      insertposition: config.insertposition ? config.insertposition : 'afterbegin',
      swiper_title: config.swiper_title ? config.swiper_title : '推广链接',
      swiper_list: swiper_list,
      default_descr: config.default_descr ? config.default_descr : '再怎么看我也不知道怎么描述它的啦！',
      swiper_css: config.swiper_css ? urlFor(config.swiper_css) : cdn + '/lib/swiper.min.css',
      swiper_js: config.swiper_js ? urlFor(config.swiper_js) : cdn + '/lib/swiper.min.js',
      custom_css: config.custom_css ? urlFor(config.custom_css) : cdn + '/lib/swiperstyle.css',
      custom_js: config.custom_js ? urlFor(config.custom_js) : cdn + '/lib/swiper_init.js',
    }
    // 渲染页面
    const temple_html_text = config.temple_html ? config.temple_html : env.renderString(fs.readFileSync(path.join(__dirname, './lib/slider.njk')).toString(), data);

    // cdn资源声明
    // 样式资源
    const css_text = `<link rel="stylesheet" href="${data.swiper_css}"><link rel="stylesheet" href="${data.custom_css}">`;
    // 脚本资源 — swiper_init.js 通过 PJAX 事件统一接管所有 PJAX 流程
    const js_text = `<script src="${data.swiper_js}"></script><script src="${data.custom_js}"></script>`;

    // 注入容器声明
    let get_layout_expression;
    if (data.layout_type === 'class') {// 若指定为class类型的容器
      // 则根据class类名及序列获取容器
      get_layout_expression = `document.getElementsByClassName(${jsValue(data.layout_name)})[${data.layout_index}]`;
    } else if (data.layout_type === 'id') {// 若指定为id类型的容器
      // 直接根据id获取容器
      get_layout_expression = `document.getElementById(${jsValue(data.layout_name)})`;
    } else {// 若未指定容器类型，默认使用id查询
      get_layout_expression = `document.getElementById(${jsValue(data.layout_name)})`;
    }

    // ── 生成为独立 js 文件（避免内联脚本影响 SEO）──
    // 配置文件只保存配置；HTML 注入、首次加载和 PJAX 生命周期统一由 swiper_init.js 接管。
    const swiper_html_escaped = temple_html_text.replace(/  |\r|\n/g, '');
    const swiper_js_content = `
(function () {
  'use strict';

  /* 暴露配置到全局，供 swiper_init.js 挂载时读取 */
  window.__SWIPER_CONFIG__ = {
    epage: ${jsValue(data.enable_page)},
    exclude: ${jsValue(data.exclude)},
    get_layout: function () {
      return ${get_layout_expression};
    },
    insertposition: ${jsValue(data.insertposition)},
    html: ${jsValue(swiper_html_escaped)},
    name: ${jsValue(name)}
  };

  /* 配置文件可能晚于初始化脚本加载，通过事件通知其立即挂载 */
  window.dispatchEvent(new Event('shoka:swiper:config'));
})();
`;

    hexo.route.set('js/swiper.js', swiper_js_content);

    // 注入外部脚本引用（替代原来的内联 user_info_js）
    hexo.extend.injector.register('body_end', `<script src="${urlFor('/js/swiper.js')}"></script>`, "default");
    // 注入样式资源
    hexo.extend.injector.register('body_end', js_text, "default");
    // 注入脚本资源
    hexo.extend.injector.register('head_end', css_text, "default");
  },
  hexo.extend.helper.register('priority', () => {
    // 过滤器优先级，priority 值越低，过滤器会越早执行，默认priority是10
    const pre_priority = getSwiperConfig().priority
    const priority = pre_priority ? pre_priority : 10
    return priority
  })
)

// ==================== 文章内 Swiper Tag 插件 ====================
let articleSwiperAssetsInjected = false;
let articleSwiperCount = 0;
const swiperNjkSrc = fs.readFileSync(path.join(__dirname, './lib/swiper.njk')).toString();

function injectArticleSwiperAssets() {
  if (articleSwiperAssetsInjected) return;
  articleSwiperAssetsInjected = true;
  const config = getSwiperConfig();
  const swiperCss = config.swiper_css ? urlFor(config.swiper_css) : cdn + '/lib/swiper.min.css';
  const swiperJs = config.swiper_js ? urlFor(config.swiper_js) : cdn + '/lib/swiper.min.js';
  const customCss = config.custom_css ? urlFor(config.custom_css) : cdn + '/lib/swiperstyle.css';
  const customJs = config.custom_js ? urlFor(config.custom_js) : cdn + '/lib/swiper_init.js';
  hexo.extend.injector.register('head_end',
    `<link rel="stylesheet" href="${swiperCss}"><link rel="stylesheet" href="${customCss}">`, 'default');
  hexo.extend.injector.register('body_end',
    `<script src="${swiperJs}"></script><script src="${customJs}"></script>`, 'default');
}

// ==================== gk 卡片多图轮播（构建期转换） ====================
// Shoka 主题的 gk 卡片会把多张图片堆叠在 .gk-img > .gallery 中；
// 这里在文章/页面渲染完成后把多图区域转换成 Swiper 结构，运行时由 swiper_init.js 初始化。
// 开关：条目上的 data-gk-carousel="on|off"（主题 gk 标签按 item.carousel 输出）优先，
//       缺省跟随配置 swiper.gk_carousel（默认 true）。
hexo.extend.filter.register('after_post_render', function(data) {
  if (!data || typeof data.content !== 'string') return data;
  if (data.content.indexOf('gk-img') === -1) return data;
  const config = getSwiperConfig();
  const converted = transformGkGalleries(data.content, gkAutoplayDelay(), config.gk_carousel !== false);
  if (converted !== data.content) {
    data.content = converted;
    injectArticleSwiperAssets();
  }
  return data;
});

/**
 * 解析 tag 参数。支持两种格式：
 *   key:value       → { key: 'value' }
 *   key: value      → { key: 'value' }（值在下一个 token）
 * 仅取第一个冒号分隔，后续冒号归值（如 ratio:16:9 → { ratio: '16:9' }）
 */
function parseTagArgs(args) {
  const result = {};
  let pendingKey = null;
  args.forEach(arg => {
    let val;
    if (pendingKey) {
      val = arg.replace(/,$/, '');
      result[pendingKey] = val;
      pendingKey = null;
      return;
    }
    const idx = arg.indexOf(':');
    if (idx === -1) return;
    const key = arg.substring(0, idx);
    val = arg.substring(idx + 1).replace(/,$/, '');
    if (val.length > 0) {
      result[key] = val;
    } else {
      pendingKey = key;
    }
  });
  return result;
}

/** 生成唯一 swiper ID */
function uid() { return 'as_' + (++articleSwiperCount) + '_' + Math.random().toString(36).slice(2, 8); }

/** 判断渲染结果中是否包含 Shoka 主题的 gk 卡片 */
function isGkCardHtml(html) {
  return typeof html === 'string' && html.indexOf('class="gk-item"') !== -1;
}

function hasClassName(attrs, className) {
  const match = /\bclass\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/i.exec(attrs);
  if (!match) return false;
  const value = match[1] !== undefined ? match[1] : (match[2] !== undefined ? match[2] : match[3]);
  return value.split(/\s+/).includes(className);
}

/**
 * 按 <div> 配对深度查找指定 class 的 div 块，返回 { start, end, html } 列表。
 * 支持额外属性和多个 class，用于在不引入 HTML 解析依赖的前提下定位 gk 结构。
 */
function findDivBlocks(html, className) {
  const blocks = [];
  if (typeof html !== 'string') return blocks;
  const openTagRe = /<div\b([^>]*)>/gi;
  const depthRe = /<div\b[^>]*>|<\/div\s*>/gi;
  let cursor = 0;
  while (cursor < html.length) {
    openTagRe.lastIndex = cursor;
    let targetStart = -1;
    let match;
    while ((match = openTagRe.exec(html)) !== null) {
      if (hasClassName(match[1], className)) {
        targetStart = match.index;
        break;
      }
    }
    if (targetStart === -1) break;

    depthRe.lastIndex = targetStart;
    let depth = 0;
    let end = -1;
    while ((match = depthRe.exec(html)) !== null) {
      if (match[0].startsWith('</')) {
        depth -= 1;
        if (depth === 0) { end = depthRe.lastIndex; break; }
      } else {
        depth += 1;
      }
    }
    if (end === -1) break;
    blocks.push({ start: targetStart, end: end, html: html.slice(targetStart, end) });
    cursor = end;
  }
  return blocks;
}

/**
 * 拆分 Shoka 主题 gk 卡片（`{% gk %}` / `{% gkfile %}` 的渲染结果）。
 * 返回每张卡片的完整 HTML 片段。
 */
function splitGkCards(html) {
  return findDivBlocks(html, 'gk-item').map(block => block.html);
}

/** gk 卡片多图轮播的自动播放间隔（配置 swiper.gk_autoplay，毫秒，默认 0 关闭） */
function gkAutoplayDelay() {
  const config = getSwiperConfig();
  const value = config.gk_autoplay === undefined ? 0 : config.gk_autoplay;
  if (value === false || value === 'false') return 0;
  const delay = parseInt(value, 10);
  return isNaN(delay) || delay < 0 ? 0 : delay;
}

/** gk 数据里为纵向堆叠写的 style: zoom:xx% 缩放，转成轮播后去掉，保证与单图卡片尺寸一致 */
function stripZoomStyle(imgTag) {
  return imgTag.replace(/\sstyle="([^"]*)"/i, function(matched, style) {
    const kept = style.split(';')
      .map(part => part.trim())
      .filter(part => part && !/^zoom\s*:/i.test(part))
      .join(';');
    return kept ? ` style="${kept}"` : '';
  });
}

/**
 * 把 gk 卡片的多图区域（.gk-img > .gallery）转换为 Swiper 轮播结构，
 * 单图卡片与关闭了轮播的条目保持主题原有渲染。运行时初始化见 lib/swiper_init.js。
 */
function transformGkGalleries(html, autoplay, defaultOn) {
  if (typeof html !== 'string' || html.indexOf('gk-img') === -1) return html;
  const blocks = findDivBlocks(html, 'gk-img');
  // 从后往前替换，避免前面的替换影响后面的索引
  for (let i = blocks.length - 1; i >= 0; i--) {
    const block = blocks[i];
    // 条目开关：data-gk-carousel="on|off" 优先，缺省跟随总开关
    const marker = /data-gk-carousel="(on|off)"/.exec(block.html);
    const enabled = marker ? marker[1] === 'on' : defaultOn;
    if (!enabled) continue;
    const gallery = findDivBlocks(block.html, 'gallery')[0];
    if (!gallery) continue;
    const imgs = gallery.html.match(/<img\b[^>]*>/g);
    if (!imgs || imgs.length < 2) continue;
    const slides = imgs.map(img => `<div class="swiper-slide">${stripZoomStyle(img)}</div>`).join('');
    const swiperHtml = `<div class="gk-swiper swiper" data-gk-swiper data-autoplay="${autoplay}">`
      + `<div class="swiper-wrapper">${slides}</div>`
      + '<div class="swiper-button-prev gk-nav"></div>'
      + '<div class="swiper-button-next gk-nav"></div>'
      + '<div class="swiper-pagination gk-dots"></div>'
      + '</div>';
    const newBlock = block.html.slice(0, gallery.start) + swiperHtml + block.html.slice(gallery.end);
    html = html.slice(0, block.start) + newBlock + html.slice(block.end);
  }
  return html;
}

/** 把一张 gk 卡片包装成文章内轮播的 slide */
function gkCardSlide(card) {
  return `<div class="swiper-slide as-slide as-slide--gk">
    <div class="as-slide__gk">${card}</div>
  </div>`;
}

/**
 * tag 侧 gk 开关：配置项 swiper.gk_slides，默认关闭。
 * 关闭时 {% swiper %} 不会把 gk 卡片拆成 slide，需要 {% swiper gk:true %} 或 style:gk 显式开启。
 */
function gkSlidesEnabled() {
  const config = getSwiperConfig();
  return config.gk_slides === true;
}

/**
 * {% slide %} — 轮播子项（内层标签，先于 swiper 执行）
 * 参数：cover, link, video, poster, embed, type（自动检测可不填）
 * 内容：描述文本（支持 Markdown）；type:gk 或（配置打开 gk_slides 时）内容为
 *       Shoka 主题 gk 卡片（{% gk %} / {% gkfile %}）时，卡片本体作为 slide 内容，
 *       每张卡片对应一张 slide。
 * 注册为 async：这样才可以嵌套主题里的异步标签（如 {% gkfile %}）。
 */
hexo.extend.tag.register('slide', async function(args, content) {
  const opts = parseTagArgs(args);
  // 自动检测类型
  if (!opts.type) {
    opts.type = (opts.video || opts.embed) ? 'video' : 'image';
  }

  // 兼容 Shoka 主题 gk 卡片：type:gk 显式开启，或配置 gk_slides:true 时自动识别。
  // 卡片本体即 slide 主体（多张卡片则各自成为一张 slide），不再生成封面图与描述浮层。
  if (opts.type === 'gk' || (gkSlidesEnabled() && isGkCardHtml(content))) {
    const gkCards = splitGkCards(content);
    return (gkCards.length > 0 ? gkCards : [String(content).trim()]).map(gkCardSlide).join('');
  }

  // 渲染描述（Markdown）
  let caption = '';
  if (content && content.trim()) {
    caption = hexo.render.renderSync({ text: content.trim(), engine: 'markdown' }).trim();
  }

  const linkUrl = opts.link || '';
  const linkOpen = linkUrl ? `<a class="as-slide__link" href="${linkUrl}" rel="external nofollow noreferrer">` : '';
  const linkClose = linkUrl ? '</a>' : '';

  if (opts.type === 'video') {
    // 视频 slide：复用 .blog-slider__video 结构 + 描述
    let mediaHtml;
    if (opts.embed) {
      mediaHtml = `<div class="blog-slider__video-embed">${opts.embed}</div>`;
    } else if (opts.video) {
      const poster = opts.poster ? ` poster="${opts.poster}"` : '';
      mediaHtml = `<video src="${opts.video}"${poster} muted loop playsinline controls></video>`;
    } else {
      mediaHtml = '';
    }
    return `<div class="swiper-slide as-slide blog-slider__item blog-slider__item--video">
      <div class="as-slide__media blog-slider__video">${linkOpen}${mediaHtml}${linkClose}</div>
      ${caption ? `<div class="as-slide__content blog-slider__content"><div class="as-slide__text blog-slider__text">${caption}</div></div>` : ''}
    </div>`;
  }

  // 图片 slide：复用 .blog-slider__img 结构 + 描述
  return `<div class="swiper-slide as-slide blog-slider__item">
    <div class="as-slide__media blog-slider__img">${linkOpen}<img src="${opts.cover || cdn + '/images/loading.gif'}" alt="" loading="lazy"/>${linkClose}</div>
    ${caption ? `<div class="as-slide__content blog-slider__content"><div class="as-slide__text blog-slider__text">${caption}</div></div>` : ''}
  </div>`;
}, { ends: true, async: true });

/**
 * {% swiper %} — 文章内轮播容器（外层标签）
 * 参数：style（gallery/card/gk，默认 gallery，内容为 gk 卡片时自动用 gk）、
 *      ratio（16:9/4:3/1:1，默认 16:9）、gk（true/false，是否把 gk 卡片拆成 slide）
 * 注册为 async：这样才可以嵌套主题里的异步标签（如 {% gkfile %}）。
 */
hexo.extend.tag.register('swiper', async function(args, content) {
  injectArticleSwiperAssets();
  const opts = parseTagArgs(args);
  const ratio = opts.ratio || '16:9';
  const id = uid();
  // 计算 aspect-ratio
  const ratioMap = { '16:9': '56.25%', '4:3': '75%', '1:1': '100%' };
  const paddingBottom = ratioMap[ratio] || '56.25%';
  const body = typeof content === 'string' ? content : '';
  // 兼容 Shoka 主题 gk 卡片：{% gk %} / {% gkfile %} 的输出按卡片拆分成多张 slide
  // 开关优先级：tag 参数 gk:true/false > 显式 style:gk > 配置项 swiper.gk_slides（默认关闭）
  const gk_param = opts.gk === undefined ? null : opts.gk !== 'false';
  const gk_enabled = gk_param !== null ? gk_param : (opts.style === 'gk' || gkSlidesEnabled());
  const gkCards = gk_enabled && body.indexOf('swiper-slide') === -1 ? splitGkCards(body) : [];
  // gk 卡片不拆成 slide 时，swiper 容器没有意义：直接输出原内容，
  // 否则 .gk-item 会落进 .swiper-wrapper 造成布局错乱。
  // 条目内的多图轮播由构建期转换负责，不需要外层 swiper 包裹。
  if (!gk_enabled && body.indexOf('swiper-slide') === -1 && isGkCardHtml(body)) {
    hexo.log.warn('[hexo-shoka-swiper] {% swiper %} 里的 gk 卡片没有拆成 slide（gk:false / gk_slides:false），已忽略 swiper 容器；条目内多图轮播会自动生效，无需 {% swiper %} 包裹。');
    injectArticleSwiperAssets();
    return body;
  }
  // 容器风格：显式 style 优先；否则 gk 卡片（或 gk slide）用 gk 风格
  const gk_like = body.indexOf('as-slide--gk') !== -1 || (gk_enabled && isGkCardHtml(body));
  const style = opts.style ? opts.style : (gk_like ? 'gk' : 'gallery');
  const swiperItemData = gkCards.length > 0 ? gkCards.map(gkCardSlide).join('') : body;

  const data = {
    swiperId: id,
    style: style,
    effect: style === 'card' ? 'fade' : 'slide',
    paddingBottom: paddingBottom,
    autoplay: opts.autoplay !== undefined ? opts.autoplay : '3000',
    mousewheel: opts.mousewheel !== 'false',
    swiperItemData: swiperItemData,
  };
  return env.renderString(swiperNjkSrc, data);
}, { ends: true, async: true });
