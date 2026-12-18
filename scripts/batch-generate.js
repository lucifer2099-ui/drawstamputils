import fs from 'fs';
import path from 'path';
import os from 'os';
import { fileURLToPath } from 'url';
import { createServer } from 'vite';
import puppeteer from 'puppeteer-core';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
const XLSX = require('xlsx');

// 处理 ESM 下的 __dirname
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const customeDir = path.join(rootDir, 'custome');
const outputBaseDir = path.join(customeDir, 'output');

// 支持 --force 参数强制重新生成已有目录
const forceRegenerate = process.argv.includes('--force') || process.argv.includes('-f');

// 常见 Chrome & Edge 路径列表（Windows 平台及 Linux 兼容）
function findChromeExecutable() {
    const paths = [
        'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
        'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
        'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
        'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
        '/usr/bin/google-chrome',
        path.join(os.homedir(), 'AppData\\Local\\Google\\Chrome\\Application\\chrome.exe'),
        path.join(os.homedir(), 'AppData\\Local\\Microsoft\\Edge\\Application\\msedge.exe'),
    ];

    for (const p of paths) {
        if (fs.existsSync(p)) {
            return p;
        }
    }
    return null;
}

// 获取输出目录名（直接以企业名称作为目录，并进行安全转义防止路径遍历）
function getOutputDir(baseName) {
    const safeBaseName = baseName.replace(/[\/\\]/g, '_');
    if (!fs.existsSync(outputBaseDir)) {
        fs.mkdirSync(outputBaseDir, { recursive: true });
    }
    return path.join(outputBaseDir, safeBaseName);
}

// 字符串 FNV-1a 确定性哈希（保证同一企业生成恒定一致的 13 位印章防伪编码）
function fnv1aHash(str) {
    let h = 2166136261 >>> 0;
    for (let i = 0; i < str.length; i++) {
        h ^= str.charCodeAt(i);
        h = Math.imul(h, 16777619) >>> 0;
    }
    return h >>> 0;
}

// 根据企业名称智能匹配 6 位行政区划前缀并生成恒定的 13 位公安备案印章编码
function generateDeterministicSealCode(companyName) {
    const regionRules = [
        { kw: '鼓楼', prefixes: ['320302'] },
        { kw: '云龙', prefixes: ['320303'] },
        { kw: '贾汪', prefixes: ['320305'] },
        { kw: '泉山', prefixes: ['320311'] },
        { kw: '铜山', prefixes: ['320312'] },
        { kw: '丰县', prefixes: ['320321'] },
        { kw: '沛县', prefixes: ['320322'] },
        { kw: '睢宁', prefixes: ['320324'] },
        { kw: '新沂', prefixes: ['320381'] },
        { kw: '邳州', prefixes: ['320382'] },
        { kw: '徐州', prefixes: ['320302', '320303', '320311', '320312', '320371'] },
        { kw: '南京', prefixes: ['320102', '320104', '320106', '320115'] },
        { kw: '无锡', prefixes: ['320213', '320211', '320214'] },
        { kw: '常州', prefixes: ['320402', '320411', '320412'] },
        { kw: '苏州', prefixes: ['320505', '320506', '320508', '320571'] },
        { kw: '南通', prefixes: ['320602', '320612'] },
        { kw: '连云港', prefixes: ['320706', '320703'] },
        { kw: '淮安', prefixes: ['320802', '320812'] },
        { kw: '盐城', prefixes: ['320902', '320903'] },
        { kw: '扬州', prefixes: ['321002', '321003'] },
        { kw: '镇江', prefixes: ['321102', '321111'] },
        { kw: '泰州', prefixes: ['321202', '321203'] },
        { kw: '宿迁', prefixes: ['321302', '321311'] },
        { kw: '北京', prefixes: ['110105', '110108', '110101'] },
        { kw: '上海', prefixes: ['310115', '310104', '310106'] },
        { kw: '广州', prefixes: ['440106', '440104', '440111'] },
        { kw: '深圳', prefixes: ['440304', '440305', '440306'] },
        { kw: '杭州', prefixes: ['330106', '330108', '330105'] },
    ];

    const h1 = fnv1aHash(companyName);
    const h2 = fnv1aHash(companyName + '#seal_serial');

    let areaCode = '320311';
    let matched = false;
    for (const rule of regionRules) {
        if (companyName.includes(rule.kw)) {
            areaCode = rule.prefixes[h1 % rule.prefixes.length];
            matched = true;
            break;
        }
    }
    if (!matched) {
        const fallbackPrefixes = ['320302', '320303', '320311', '320312'];
        areaCode = fallbackPrefixes[h1 % fallbackPrefixes.length];
    }

    // 后 7 位备案流水号（常见 70xxxxx / 00xxxxx 号段）
    const serialLead = (h1 % 3 === 0) ? '0' : '7';
    const serialRest = String((h2 % 899999) + 100000).padStart(6, '0');
    return `${areaCode}${serialLead}${serialRest}`;
}

// 计算企业名称在环形排布中的等效字符单元数（与 DrawCompanyUtils 括号紧凑度一致）
function computeEffectiveArcUnits(companyName) {
    let units = 0;
    for (const ch of Array.from(companyName)) {
        if (ch === '（' || ch === '）') units += 0.64;
        else if (ch === '(' || ch === ')') units += 0.54;
        else units += 1;
    }
    return Math.max(1, units);
}

// 为每一次盖章生成独立、逼真的物理手压与光学成像扰动参数（“一章一态”）
function buildPerImagePhysicalConfig(baseConfig, imageIndex) {
    const cfg = JSON.parse(JSON.stringify(baseConfig));
    const rand = (min, max) => min + Math.random() * (max - min);

    // 1. 激活并随机化物理印泥与盖章手压场
    if (!cfg.agingEffect) cfg.agingEffect = {};
    cfg.agingEffect.applyAging = true;
    if (cfg.agingEffect.agingMode !== 'legacy') {
        cfg.agingEffect.agingMode = 'physical';
    }
    cfg.agingEffect.agingEffectParams = [];
    cfg.agingEffect.seed = Math.random() * 0.999 + 0.0005;

    // 真实手握盖章常见重压偏心方向：偏向中上、右上或左上（-145° ~ -35°），使下方/侧方产生自然轻压断笔与残缺编码；偶发全向随机
    const preferTopPress = Math.random() < 0.75;
    cfg.agingEffect.pressureAngle = preferTopPress
        ? (rand(-148, -32) + 360) % 360
        : rand(0, 360);

    cfg.agingEffect.agingIntensity = Number(rand(23, 38).toFixed(1));
    cfg.agingEffect.pressureGradient = Math.round(rand(32, 56));
    cfg.agingEffect.inkWetness = Math.round(rand(46, 66));
    cfg.agingEffect.edgeBleed = Math.round(rand(44, 66));
    cfg.agingEffect.hollowRingStrength = Math.round(rand(45, 76));
    cfg.agingEffect.smudgeStrength = Math.round(rand(18, 42));

    // 2. 激活并随机化盖章几何姿态、真实扫描白纸底色与镜头微离焦退化
    const sign = (imageIndex % 2 === 0 ? 1 : -1) * (Math.random() < 0.75 ? 1 : -1);
    const tiltMagnitude = rand(2.8, 17.5);
    const baseLuma = Math.floor(rand(252, 255));

    cfg.realisticPostProcess = {
        enable: true,
        seed: Math.random() * 0.999 + 0.0005,
        rotationAngle: Number((sign * tiltMagnitude).toFixed(2)),
        scaleX: Number(rand(0.985, 1.016).toFixed(4)),
        scaleY: Number(rand(0.985, 1.016).toFixed(4)),
        skewX: Number(rand(-0.014, 0.014).toFixed(4)),
        skewY: Number(rand(-0.014, 0.014).toFixed(4)),
        paddingMm: Number(rand(4.8, 6.6).toFixed(2)),
        offsetJitterMm: Number(rand(0.8, 1.6).toFixed(2)),
        paperTint: [
            baseLuma,
            Math.max(250, baseLuma - Math.floor(rand(0, 1.6))),
            Math.max(249, baseLuma - Math.floor(rand(0.5, 2.5)))
        ],
        paperTexture: Math.round(rand(16, 30)),
        defocusBlur: Number(rand(0.42, 0.72).toFixed(2)),
        chromaticSpread: Number(rand(0.15, 0.26).toFixed(2)),
        sensorNoise: Number(rand(0.65, 1.25).toFixed(2)),
        jpegQuality: Number(rand(0.84, 0.92).toFixed(2))
    };

    return cfg;
}

async function main() {
    console.log('====== 📥 开始解析数据与加载模板 ======');
    if (forceRegenerate) {
        console.log('⚡ 已开启 --force 强制重生成模式，将覆盖已有输出文件。');
    }

    const excelPath = path.join(customeDir, 'company.xlsx');
    const templateJsonDir = path.join(customeDir, 'json');
    const generalJsonPath = path.join(customeDir, 'general.json');
    const generalPlJsonPath = path.join(customeDir, 'general-pl.json');
    const generalComJsonPath = path.join(customeDir, 'general-com.json');

    const companies = [];

    // 1. 读取 Excel 公司列表（支持 A列:公司名, B列:数量, C列:类型[com/pl/ht], D列[可选]:自定义印章类型文字, E列[可选]:自定义13位防伪编码）
    if (fs.existsSync(excelPath)) {
        try {
            const workbook = XLSX.readFile(excelPath);
            const sheetName = workbook.SheetNames[0];
            const worksheet = workbook.Sheets[sheetName];
            const rawRows = XLSX.utils.sheet_to_json(worksheet, { header: 1 });

            let dataStartIdx = 0;
            if (rawRows.length > 0) {
                const firstCell = String(rawRows[0][0] || '').trim();
                const headerKeywords = ['company', '公司名称', '公司', '企业名称', '名称', 'name', '企业', 'a列'];
                if (headerKeywords.includes(firstCell.toLowerCase())) {
                    dataStartIdx = 1;
                }
            }

            for (let i = dataStartIdx; i < rawRows.length; i++) {
                const row = rawRows[i];
                if (!row || row.length === 0) continue;
                const name = String(row[0] || '').trim();
                if (!name) continue;

                let count = 1;
                if (row.length > 1) {
                    const val = parseInt(row[1], 10);
                    if (!isNaN(val) && val > 0) {
                        count = val;
                    }
                }
                const type = row.length > 2 ? String(row[2] || '').trim().toLowerCase() : '';
                const customStampType = row.length > 3 ? String(row[3] || '').trim() : '';
                const customCode = row.length > 4 ? String(row[4] || '').trim() : '';
                companies.push({ name, count, type, customStampType, customCode });
            }
        } catch (err) {
            console.warn('⚠️ 读取 Excel 文件失败:', err.message);
        }
    }

    // 若 Excel 未配置或不存在，自动从 json 目录中直接发现企业配置文件
    if (companies.length === 0 && fs.existsSync(templateJsonDir)) {
        const jsonFiles = fs.readdirSync(templateJsonDir).filter(f => f.endsWith('.json') && !['general.json', 'general-pl.json', 'general-com.json'].includes(f));
        for (const file of jsonFiles) {
            const name = path.basename(file, '.json');
            companies.push({ name, count: 1, type: '', customStampType: '', customCode: '' });
        }
    }

    if (companies.length === 0) {
        console.error('❌ 未找到待生成的企业名单。请在 custome/company.xlsx 中配置企业名单，或在 custome/json/ 下放置 json 配置文件。');
        process.exit(1);
    }

    console.log(`📋 共获取到 ${companies.length} 个目标企业:`);
    console.log(companies.map(c => ` - ${c.name} (生成数量: ${c.count}张${c.type ? `, 类型: ${c.type}` : ''})`).join('\n'));

    // 过滤掉 output 目录中已有结果文件的企业（除非传入 --force）
    const pendingCompanies = [];
    for (const item of companies) {
        const targetDir = getOutputDir(item.name);
        if (!forceRegenerate && fs.existsSync(targetDir)) {
            const existingFiles = fs.readdirSync(targetDir).filter(f => /\.(jpe?g|png|svg)$/i.test(f));
            if (existingFiles.length > 0) {
                console.log(`⏭️ [${item.name}] 输出目录 (${path.relative(rootDir, targetDir)}) 已存在 ${existingFiles.length} 个结果文件，直接跳过。(如需重生成可传 --force)`);
                continue;
            }
        }
        pendingCompanies.push(item);
    }

    if (pendingCompanies.length === 0) {
        console.log('\n🎉 所有企业的输出目录均已有结果文件，无需重复生成！');
        return;
    }

    // 2. 预先加载通用模板配置
    const loadedTemplates = {};
    function loadTemplate(filePath, filename) {
        if (fs.existsSync(filePath)) {
            try {
                const cfg = JSON.parse(fs.readFileSync(filePath, 'utf8'));
                console.log(`📂 已成功加载通用印章模板 [${filename}]。`);
                return cfg;
            } catch (err) {
                console.error(`❌ 解析通用模板 [${filename}] 失败:`, err.message);
            }
        } else {
            console.warn(`⚠️ 未找到通用模板 [${filename}]。`);
        }
        return null;
    }

    loadedTemplates['general.json'] = loadTemplate(generalJsonPath, 'general.json');
    loadedTemplates['general-pl.json'] = loadTemplate(generalPlJsonPath, 'general-pl.json');
    loadedTemplates['general-com.json'] = loadTemplate(generalComJsonPath, 'general-com.json');

    // 3. 查找 Chrome 可执行文件
    const chromePath = findChromeExecutable();
    if (!chromePath) {
        console.error('❌ 错误: 未能在系统中查找到已安装的 Chrome 或 Edge 浏览器。请安装 Chrome 后再试。');
        process.exit(1);
    }
    console.log(`🔍 查找到本地 Chrome 引擎路径: ${chromePath}`);

    // 4. 启动 Vite 开发服务器（提供前端 Canvas 渲染宿主环境）
    console.log('⚡ 正在启动临时印章渲染服务器...');
    const server = await createServer({
        root: rootDir,
        configFile: path.join(rootDir, 'config', 'vite.config.ts'),
        server: {
            port: 5199,
            host: 'localhost',
            fs: {
                allow: [rootDir]
            }
        }
    });
    await server.listen();
    const serverUrl = 'http://localhost:5199';
    console.log(`🚀 临时服务器已启动并监听: ${serverUrl}`);

    // 5. 启动 Puppeteer Headless 浏览器
    console.log('🤖 正在启动 Headless 渲染浏览器...');
    const browser = await puppeteer.launch({
        executablePath: chromePath,
        headless: true,
        args: ['--no-sandbox', '--disable-setuid-sandbox']
    });
    const page = await browser.newPage();
    await page.goto(serverUrl, { waitUntil: 'networkidle2' });
    // 确保系统字体渲染就绪
    await page.evaluate(async () => {
        if (document.fonts && document.fonts.ready) {
            await document.fonts.ready;
        }
    });
    console.log('🌐 浏览器渲染视口已就绪。');

    // 6. 执行批量生成
    console.log('\n====== 🎨 开始批量渲染真实感印章 ======');
    for (const item of pendingCompanies) {
        const companyName = item.name;
        const generateCount = item.count;
        const type = (item.type || '').trim().toLowerCase();
        const targetDir = getOutputDir(companyName);

        let configToUse = null;
        let templateFileName = '';
        let isGeneralTemplate = false;

        // 1. 优先尝试匹配以企业名称命名的专属 JSON 文件
        let customJsonPath = path.join(templateJsonDir, `${companyName}.json`);
        if (!fs.existsSync(customJsonPath)) {
            const rootCustomJsonPath = path.join(customeDir, `${companyName}.json`);
            if (fs.existsSync(rootCustomJsonPath)) {
                customJsonPath = rootCustomJsonPath;
            }
        }
        if (fs.existsSync(customJsonPath)) {
            try {
                configToUse = JSON.parse(fs.readFileSync(customJsonPath, 'utf8'));
                templateFileName = path.basename(customJsonPath);
                isGeneralTemplate = false;
            } catch (err) {
                console.warn(`⚠️ 读取或解析企业专属配置失败: ${path.basename(customJsonPath)}, 错误:`, err.message);
            }
        }

        // 2. 若无专属 JSON 配置文件，根据 company.xlsx C列判定通用模板类型：
        // pl -> general-pl.json (个体工商户章)
        // com -> general-com.json (企业公章)
        // ht / contract / 合同专用章 / 未指定 -> general.json (合同专用章)
        if (!configToUse) {
            if (type === 'pl') {
                if (loadedTemplates['general-pl.json']) {
                    configToUse = JSON.parse(JSON.stringify(loadedTemplates['general-pl.json']));
                    templateFileName = 'general-pl.json';
                    isGeneralTemplate = true;
                } else if (loadedTemplates['general.json']) {
                    configToUse = JSON.parse(JSON.stringify(loadedTemplates['general.json']));
                    templateFileName = 'general.json (回退)';
                    isGeneralTemplate = true;
                }
            } else if (type === 'com') {
                if (loadedTemplates['general-com.json']) {
                    configToUse = JSON.parse(JSON.stringify(loadedTemplates['general-com.json']));
                    templateFileName = 'general-com.json';
                    isGeneralTemplate = true;
                } else if (loadedTemplates['general.json']) {
                    configToUse = JSON.parse(JSON.stringify(loadedTemplates['general.json']));
                    templateFileName = 'general.json (回退)';
                    isGeneralTemplate = true;
                }
            } else {
                if (loadedTemplates['general.json']) {
                    configToUse = JSON.parse(JSON.stringify(loadedTemplates['general.json']));
                    templateFileName = 'general.json';
                    isGeneralTemplate = true;
                } else if (loadedTemplates['general-com.json']) {
                    configToUse = JSON.parse(JSON.stringify(loadedTemplates['general-com.json']));
                    templateFileName = 'general-com.json';
                    isGeneralTemplate = true;
                }
            }
        }

        if (!configToUse) {
            console.warn(`⚠️ [${companyName}] 未找到可用的印章配置模板，跳过生成。`);
            continue;
        }

        const sealCode = item.customCode || generateDeterministicSealCode(companyName);

        if (isGeneralTemplate) {
            console.log(`✨ [${companyName}] 类型 [${type || '默认合同章'}]，加载模板 [${templateFileName}]，备案编码 [${sealCode}]...`);

            // 替换企业名称并根据等效字数自适应弧度、字高与压缩比（确保与底部 13 位防伪编码留出黄金间距）
            const effectiveUnits = computeEffectiveArcUnits(companyName);
            const targetDeg = Math.min(242, Math.max(218, 204 + effectiveUnits * 2.15));
            const targetPiRatio = targetDeg / 180;
            const dynamicFactor = Number((effectiveUnits / (4 * (targetPiRatio - 0.5))).toFixed(3));

            const adaptiveFontHeight = effectiveUnits > 16
                ? Math.max(5.1, Number((6.05 - (effectiveUnits - 14) * 0.14).toFixed(2)))
                : (type === 'pl' ? 5.65 : 6.05);
            const adaptiveCompression = effectiveUnits > 15
                ? Math.max(0.54, Number((0.64 - (effectiveUnits - 13) * 0.016).toFixed(2)))
                : 0.64;

            const applyCompanyParams = (companyObj) => {
                companyObj.companyName = companyName;
                companyObj.textDistributionFactor = dynamicFactor;
                companyObj.fontHeight = adaptiveFontHeight;
                companyObj.compression = adaptiveCompression;
                companyObj.fontWeight = 400;
                companyObj.textStretch = 1.06;
                companyObj.adjustEllipseText = false;
            };

            if (configToUse.company) {
                applyCompanyParams(configToUse.company);
            }
            if (configToUse.companyList && Array.isArray(configToUse.companyList)) {
                configToUse.companyList.forEach(applyCompanyParams);
            }

            // 如果 Excel D 列指定了自定义印章类型文字（例如“合同专用章”/“财务专用章”），动态注入并微调五角星位置
            if (item.customStampType) {
                const baseTypeCfg = configToUse.stampType || {
                    fontHeight: 4.45,
                    fontFamily: "DengXian, FangSong, STFangsong, SimSun, sans-serif",
                    fontWidth: 3.4,
                    compression: 0.82,
                    letterSpacing: 0.35,
                    positionX: 0,
                    positionY: 0.45,
                    fontWeight: 600,
                    textStretch: 1.04,
                    lineSpacing: 1.5,
                    orientation: 'horizontal',
                    rotation: 0,
                    color: configToUse.primaryColor || '#db1f14',
                    drawAging: true
                };
                const injectedType = { ...baseTypeCfg, stampType: item.customStampType };
                configToUse.stampType = injectedType;
                configToUse.stampTypeList = [injectedType];
                if (configToUse.drawStar) {
                    configToUse.drawStar.starDiameter = Math.min(configToUse.drawStar.starDiameter || 12.2, 12.2);
                    configToUse.drawStar.starPositionY = -1.1;
                }
            }

            // 注入同一企业恒定专属的 13 位公安备案防伪编码
            if (configToUse.stampCode) {
                configToUse.stampCode.code = sealCode;
                configToUse.stampCode.fontWeight = 600;
                configToUse.stampCode.fontHeight = 1.95;
                configToUse.stampCode.drawAging = true;
            }
            if (configToUse.stampCodeList && Array.isArray(configToUse.stampCodeList) && configToUse.stampCodeList.length > 0) {
                configToUse.stampCodeList[0].code = sealCode;
                configToUse.stampCodeList[0].fontWeight = 600;
                configToUse.stampCodeList[0].fontHeight = 1.95;
                configToUse.stampCodeList[0].drawAging = true;
            } else if (configToUse.stampCode) {
                configToUse.stampCodeList = [JSON.parse(JSON.stringify(configToUse.stampCode))];
            }
        } else {
            console.log(`✨ [${companyName}] 匹配到专属配置文件 [${templateFileName}]，开始生成 ${generateCount} 张真实感印章...`);
        }

        // 确保目标输出目录存在
        if (!fs.existsSync(targetDir)) {
            fs.mkdirSync(targetDir, { recursive: true });
        }

        for (let i = 1; i <= generateCount; i++) {
            // 每张独立采样物理按压力度、偏心方向、墨量、盖章旋转倾角、纸张肌理与镜头微离焦参数
            const perImageConfig = buildPerImagePhysicalConfig(configToUse, i);
            const jpegQuality = perImageConfig.realisticPostProcess?.jpegQuality ?? 0.88;

            const base64Data = await page.evaluate(async (configObj, quality) => {
                let canvas = document.getElementById('batch-render-canvas');
                if (!canvas) {
                    canvas = document.createElement('canvas');
                    canvas.id = 'batch-render-canvas';
                    canvas.width = 640;
                    canvas.height = 640;
                    canvas.style.position = 'absolute';
                    canvas.style.top = '-9999px';
                    canvas.style.left = '-9999px';
                    document.body.appendChild(canvas);
                }

                if (!window.DrawStampUtils) {
                    throw new Error('全局挂载的 DrawStampUtils 未定义');
                }
                if (!window.__batchStampUtilsInstance) {
                    window.__batchStampUtilsInstance = new window.DrawStampUtils(canvas, 10);
                }
                const utils = window.__batchStampUtilsInstance;

                utils.setDrawConfigs(configObj);
                const refreshSecurity = !!(configObj.securityPattern && configObj.securityPattern.openSecurityPattern);
                const refreshRoughEdge = !!(configObj.roughEdge && configObj.roughEdge.drawRoughEdge);
                utils.refreshStamp(refreshSecurity, true, refreshRoughEdge);

                return await utils.exportStampAsDataURL('jpeg', quality);
            }, perImageConfig, jpegQuality);

            if (!base64Data) {
                console.error(` ❌ 导出图片 ${i} 失败`);
                continue;
            }

            const buffer = Buffer.from(base64Data.split(',')[1], 'base64');
            const filePath = path.join(targetDir, `${i}.jpg`);
            await fs.promises.writeFile(filePath, buffer);
            console.log(`    -> 已生成: ${path.relative(rootDir, filePath)} (倾角: ${perImageConfig.realisticPostProcess.rotationAngle}°, 压向: ${Math.round(perImageConfig.agingEffect.pressureAngle)}°)`);
        }
        console.log(`✅ [${companyName}] 的 ${generateCount} 张印章已全部写入: ${path.relative(rootDir, targetDir)}`);
    }

    // 7. 清理工作空间并安全关闭
    console.log('\n====== 🧹 正在清理和关闭环境 ======');
    await browser.close();
    await server.close();
    console.log('🎉 批量印章生成任务圆满结束！');
}

main().catch(err => {
    console.error('❌ 执行批量生成时发生未捕获异常:', err);
    process.exit(1);
});
