import { IAgingEffect, IRealisticPostProcess } from '../DrawStampTypes'

/**
 * 确定性伪随机数生成器 (Mulberry32)
 */
export function createSeededRandom(seed: number): () => number {
    let a = (Math.floor(seed * 2147483647) ^ 0x6d2b79f5) >>> 0
    if (a === 0) a = 0x9e3779b9
    return function () {
        a |= 0
        a = (a + 0x6d2b79f5) | 0
        let t = Math.imul(a ^ (a >>> 15), 1 | a)
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
}

/**
 * 字符串确定性哈希（用于为同一企业生成稳定一致的印章基底特征/备案编码）
 */
export function hashStringToSeed(str: string): number {
    let h = 2166136261 >>> 0
    for (let i = 0; i < str.length; i++) {
        h ^= str.charCodeAt(i)
        h = Math.imul(h, 16777619)
    }
    return (h >>> 0) / 4294967296
}

/**
 * 高性能二维梯度柏林噪声 (2D Gradient Noise + FBM)
 */
export class FastNoise2D {
    private perm: Uint8Array
    private gradX: Float32Array
    private gradY: Float32Array

    constructor(seed: number = 0.12345) {
        const rng = createSeededRandom(seed)
        this.perm = new Uint8Array(512)
        this.gradX = new Float32Array(256)
        this.gradY = new Float32Array(256)

        const p = new Uint8Array(256)
        for (let i = 0; i < 256; i++) {
            p[i] = i
            const angle = rng() * Math.PI * 2
            this.gradX[i] = Math.cos(angle)
            this.gradY[i] = Math.sin(angle)
        }
        for (let i = 255; i > 0; i--) {
            const j = Math.floor(rng() * (i + 1))
            const tmp = p[i]
            p[i] = p[j]
            p[j] = tmp
        }
        for (let i = 0; i < 512; i++) {
            this.perm[i] = p[i & 255]
        }
    }

    /**
     * 单层二维平滑梯度噪声，返回值约在 [-1, 1]
     */
    noise(x: number, y: number): number {
        const X = Math.floor(x)
        const Y = Math.floor(y)
        const xf = x - X
        const yf = y - Y

        const xi = X & 255
        const yi = Y & 255

        const u = xf * xf * xf * (xf * (xf * 6 - 15) + 10)
        const v = yf * yf * yf * (yf * (yf * 6 - 15) + 10)

        const perm = this.perm
        const gx = this.gradX
        const gy = this.gradY

        const aa = perm[perm[xi] + yi]
        const ab = perm[perm[xi] + yi + 1]
        const ba = perm[perm[xi + 1] + yi]
        const bb = perm[perm[xi + 1] + yi + 1]

        const x1 = (gx[aa] * xf + gy[aa] * yf) * (1 - u) + (gx[ba] * (xf - 1) + gy[ba] * yf) * u
        const x2 =
            (gx[ab] * xf + gy[ab] * (yf - 1)) * (1 - u) +
            (gx[bb] * (xf - 1) + gy[bb] * (yf - 1)) * u

        return (x1 * (1 - v) + x2 * v) * 1.4142
    }

    /**
     * 分形布朗运动 (FBM)，返回值归一化到 [0, 1]
     */
    fbm(x: number, y: number, octaves: number = 3, lacunarity: number = 2.05, gain: number = 0.5): number {
        let sum = 0
        let amp = 1
        let freq = 1
        let maxAmp = 0
        for (let i = 0; i < octaves; i++) {
            sum += this.noise(x * freq + i * 17.3, y * freq + i * 31.7) * amp
            maxAmp += amp
            amp *= gain
            freq *= lacunarity
        }
        const normalized = sum / maxAmp
        return Math.max(0, Math.min(1, normalized * 0.5 + 0.5))
    }
}

function clamp(v: number, min: number, max: number): number {
    return v < min ? min : v > max ? max : v
}

function smoothstep(edge0: number, edge1: number, x: number): number {
    const t = clamp((x - edge0) / Math.max(1e-5, edge1 - edge0), 0, 1)
    return t * t * (3 - 2 * t)
}

/**
 * 快速分离式一维高斯近似模糊（针对单通道 Float32Array）
 */
export function blurFloatChannel(
    src: Float32Array,
    width: number,
    height: number,
    sigma: number
): Float32Array {
    if (sigma <= 0.05) {
        return new Float32Array(src)
    }
    // 生成一维高斯核
    const radius = Math.max(1, Math.ceil(sigma * 2.4))
    const kernelSize = radius * 2 + 1
    const kernel = new Float32Array(kernelSize)
    const twoSigmaSq = 2 * sigma * sigma
    let kSum = 0
    for (let i = -radius; i <= radius; i++) {
        const w = Math.exp(-(i * i) / twoSigmaSq)
        kernel[i + radius] = w
        kSum += w
    }
    for (let i = 0; i < kernelSize; i++) {
        kernel[i] /= kSum
    }

    const temp = new Float32Array(width * height)
    const dst = new Float32Array(width * height)

    // 水平卷积
    for (let y = 0; y < height; y++) {
        const rowOffset = y * width
        for (let x = 0; x < width; x++) {
            let acc = 0
            for (let k = -radius; k <= radius; k++) {
                const sx = x + k < 0 ? 0 : x + k >= width ? width - 1 : x + k
                acc += src[rowOffset + sx] * kernel[k + radius]
            }
            temp[rowOffset + x] = acc
        }
    }

    // 垂直卷积
    for (let y = 0; y < height; y++) {
        const rowOffset = y * width
        for (let x = 0; x < width; x++) {
            let acc = 0
            for (let k = -radius; k <= radius; k++) {
                const sy = y + k < 0 ? 0 : y + k >= height ? height - 1 : y + k
                acc += temp[sy * width + x] * kernel[k + radius]
            }
            dst[rowOffset + x] = acc
        }
    }

    return dst
}

/**
 * 双线性插值采样单通道 Float32Array
 */
function sampleBilinear(buf: Float32Array, width: number, height: number, x: number, y: number): number {
    const cx = clamp(x, 0, width - 1.001)
    const cy = clamp(y, 0, height - 1.001)
    const x0 = Math.floor(cx)
    const y0 = Math.floor(cy)
    const fx = cx - x0
    const fy = cy - y0
    const idx00 = y0 * width + x0
    const v00 = buf[idx00]
    const v10 = buf[idx00 + 1]
    const v01 = buf[idx00 + width]
    const v11 = buf[idx00 + width + 1]
    const top = v00 + (v10 - v00) * fx
    const bottom = v01 + (v11 - v01) * fx
    return top + (bottom - top) * fy
}

/**
 * 解析颜色字符串为 RGB 三元组
 */
export function parseColorToRgb(color: string, ctx?: CanvasRenderingContext2D): [number, number, number] {
    const trimmed = (color || '#d81e12').trim()
    if (/^#[0-9a-fA-F]{6}$/.test(trimmed)) {
        return [
            parseInt(trimmed.slice(1, 3), 16),
            parseInt(trimmed.slice(3, 5), 16),
            parseInt(trimmed.slice(5, 7), 16)
        ]
    }
    if (/^#[0-9a-fA-F]{3}$/.test(trimmed)) {
        return [
            parseInt(trimmed[1] + trimmed[1], 16),
            parseInt(trimmed[2] + trimmed[2], 16),
            parseInt(trimmed[3] + trimmed[3], 16)
        ]
    }
    if (ctx) {
        ctx.save()
        ctx.fillStyle = trimmed
        const resolved = ctx.fillStyle
        ctx.restore()
        if (/^#[0-9a-fA-F]{6}$/.test(resolved)) {
            return [
                parseInt(resolved.slice(1, 3), 16),
                parseInt(resolved.slice(3, 5), 16),
                parseInt(resolved.slice(5, 7), 16)
            ]
        }
    }
    return [218, 28, 18]
}

export interface PhysicalStampContext {
    centerX: number
    centerY: number
    radiusX: number
    radiusY: number
    borderWidthPx: number
    mmToPixel: number
    primaryColor: string
    isEllipse: boolean
}

/**
 * 核心物理印章渲染引擎：
 * 1. 橡胶字模微膨胀与笔画转角圆钝化（消除矢量尖锐感）
 * 2. 纸张毛细纤维浸润轮廓微位移 + 局部微蹭印粘连
 * 3. 印油受压边缘积墨 + 外圈局部挤压空心双线效应
 * 4. 盖章偏心手压梯度场 + 多尺度连通磨损（重压实心区饱满不碎，轻压区/底部小字自然断笔残缺）
 * 5. 印泥墨层厚度到朱红深浅色域的物理色彩映射
 */
export function applyPhysicalStampAging(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    agingConfig: IAgingEffect,
    physCtx: PhysicalStampContext,
    forceRefresh: boolean = false
): void {
    if (!agingConfig.applyAging) return

    if (forceRefresh || agingConfig.seed === undefined || agingConfig.seed <= 0) {
        agingConfig.seed = Math.random() * 0.9999 + 0.0001
    }

    const seed = agingConfig.seed
    const rng = createSeededRandom(seed)
    const noiseMacro = new FastNoise2D(seed * 1.13 + 0.07)
    const noiseEdge = new FastNoise2D(seed * 2.71 + 0.31)
    const noiseMicro = new FastNoise2D(seed * 4.19 + 0.53)

    const imageData = ctx.getImageData(0, 0, width, height)
    if (!imageData || !imageData.data || imageData.data.length < width * height * 4) return
    const data = imageData.data

    // 计算印章有效包围盒，仅处理有效区域以保证极速性能
    const marginPx = Math.ceil(6 * physCtx.mmToPixel)
    const minX = Math.max(0, Math.floor(physCtx.centerX - physCtx.radiusX - marginPx))
    const maxX = Math.min(width - 1, Math.ceil(physCtx.centerX + physCtx.radiusX + marginPx))
    const minY = Math.max(0, Math.floor(physCtx.centerY - physCtx.radiusY - marginPx))
    const maxY = Math.min(height - 1, Math.ceil(physCtx.centerY + physCtx.radiusY + marginPx))

    if (minX >= maxX || minY >= maxY) return

    const subW = maxX - minX + 1
    const subH = maxY - minY + 1
    const subCount = subW * subH

    // 提取原始覆盖率通道与基础像素颜色
    const rawAlpha = new Float32Array(subCount)
    let hasAnyInk = false
    for (let sy = 0; sy < subH; sy++) {
        const srcRow = (minY + sy) * width + minX
        const dstRow = sy * subW
        for (let sx = 0; sx < subW; sx++) {
            const a = data[(srcRow + sx) * 4 + 3] / 255
            rawAlpha[dstRow + sx] = a
            if (a > 0.01) hasAnyInk = true
        }
    }
    if (!hasAnyInk) return

    const pxScale = Math.max(0.5, physCtx.mmToPixel / 10)
    const intensityNorm = clamp((agingConfig.agingIntensity ?? 32) / 100, 0, 1)
    const wetnessNorm = clamp((agingConfig.inkWetness ?? 58) / 100, 0, 1)
    const edgeBleedNorm = clamp((agingConfig.edgeBleed ?? 52) / 100, 0, 1)
    const pressureGradNorm = clamp((agingConfig.pressureGradient ?? 55) / 100, 0, 1)
    const hollowRingNorm = clamp((agingConfig.hollowRingStrength ?? 52) / 100, 0, 1)
    const smudgeNorm = clamp((agingConfig.smudgeStrength ?? 35) / 100, 0, 1)

    // 盖章手压重压朝向角度（若未指定则由 seed 派生自然方向，偏向中上/右上等常见手握盖章姿态）
    const pressAngleDeg =
        agingConfig.pressureAngle !== undefined
            ? agingConfig.pressureAngle
            : rng() * 360
    const pressAngleRad = (pressAngleDeg * Math.PI) / 180
    const pressDirX = Math.cos(pressAngleRad)
    const pressDirY = Math.sin(pressAngleRad)

    // 蹭印微滑移方向（近似垂直于或略偏离受压轴）
    const slipAngle = pressAngleRad + (rng() - 0.5) * 1.4
    const slipDx = Math.cos(slipAngle) * (0.85 + smudgeNorm * 1.05) * pxScale
    const slipDy = Math.sin(slipAngle) * (0.85 + smudgeNorm * 1.05) * pxScale

    // Step 1: 局部微蹭印粘连（仅在随机局部扇区轻微生效，模拟复杂笔画如“螺壳”轻度粘连）
    const smudgedAlpha = new Float32Array(rawAlpha)
    if (smudgeNorm > 0.05) {
        for (let sy = 2; sy < subH - 2; sy++) {
            const gy = minY + sy
            const dstRow = sy * subW
            for (let sx = 2; sx < subW - 2; sx++) {
                const gx = minX + sx
                // 低频掩码控制只有部分区域发生微蹭印
                const smudgeMask = noiseMacro.fbm(
                    (gx - physCtx.centerX) / (26 * pxScale) + 9.1,
                    (gy - physCtx.centerY) / (26 * pxScale) - 4.7,
                    2
                )
                if (smudgeMask > 0.56) {
                    const localWeight = smoothstep(0.56, 0.82, smudgeMask) * (0.16 + 0.24 * smudgeNorm)
                    const slipped = sampleBilinear(rawAlpha, subW, subH, sx - slipDx, sy - slipDy)
                    const base = rawAlpha[dstRow + sx]
                    smudgedAlpha[dstRow + sx] = Math.min(1, base + slipped * localWeight * (1 - base * 0.55))
                }
            }
        }
    }

    // Step 2: 橡胶字模圆润化（软模糊 + 饱满度重映射）与内部厚度场计算
    // softMold 决定字模接触圆角与细横画增粗；deepInterior 用于区分笔画边缘（积墨）与笔画中心（薄墨/粗笔画实心度）
    const moldSigma = (0.48 + wetnessNorm * 0.42) * pxScale
    const softMold = blurFloatChannel(smudgedAlpha, subW, subH, moldSigma)
    const deepInterior = blurFloatChannel(softMold, subW, subH, 1.35 * pxScale)

    const baseRgb = parseColorToRgb(physCtx.primaryColor, ctx)
    const invRx = 1 / Math.max(1, physCtx.radiusX)
    const invRy = 1 / Math.max(1, physCtx.radiusY)
    const avgRadius = (physCtx.radiusX + physCtx.radiusY) * 0.5
    const halfBorderW = Math.max(1, physCtx.borderWidthPx * 0.5)

    // 手动做旧擦除点列表
    const manualPoints = agingConfig.manualAgingPoints || []

    // Step 3: 逐像素合成毛细位移、边缘积墨、外圈空心压痕、偏心压力场与连通磨损
    for (let sy = 0; sy < subH; sy++) {
        const gy = minY + sy
        const dyCenter = gy - physCtx.centerY
        const normY = dyCenter * invRy
        const rowIdx = sy * subW

        for (let sx = 0; sx < subW; sx++) {
            const gx = minX + sx
            const dxCenter = gx - physCtx.centerX
            const normX = dxCenter * invRx

            // 快速跳过远离任何墨迹的空白像素
            const approx = softMold[rowIdx + sx]
            if (approx < 0.015 && deepInterior[rowIdx + sx] < 0.02) {
                continue
            }

            // 3.1 纸张纤维毛细浸润边缘微位移
            const dispAmp = (0.35 + edgeBleedNorm * 0.72) * pxScale
            const dispX =
                noiseEdge.noise(gx / (2.3 * pxScale), gy / (2.3 * pxScale)) * dispAmp +
                noiseMicro.noise(gx / (0.95 * pxScale) + 13.7, gy / (0.95 * pxScale)) * dispAmp * 0.35
            const dispY =
                noiseEdge.noise(gx / (2.3 * pxScale) + 41.2, gy / (2.3 * pxScale) + 19.8) * dispAmp +
                noiseMicro.noise(gx / (0.95 * pxScale) + 71.3, gy / (0.95 * pxScale) + 29.1) * dispAmp * 0.35

            const sampledMold = sampleBilinear(softMold, subW, subH, sx + dispX, sy + dispY)
            const sampledInterior = sampleBilinear(deepInterior, subW, subH, sx + dispX * 0.5, sy + dispY * 0.5)

            // 橡胶字模接触轮廓重映射：阈值随 wetness 下探以实现轻微膨胀圆角化
            const contactLow = 0.28 - wetnessNorm * 0.12
            const contactHigh = 0.64 - wetnessNorm * 0.08
            let moldCoverage = smoothstep(contactLow, contactHigh, sampledMold)
            if (moldCoverage <= 0.005) {
                const outOffset = (gy * width + gx) * 4
                data[outOffset + 3] = 0
                continue
            }

            // 3.2 印油边缘挤压积墨效应 (Rim Pooling)
            // 位于笔画边缘处 (moldCoverage 高但 deepInterior 较低) 印油被挤向四周形成微深积墨环
            const rimFactor = clamp(moldCoverage - sampledInterior * 0.82, 0, 1)
            let inkSupply = 0.84 + wetnessNorm * 0.18 + rimFactor * 0.32

            // 3.3 外圈受压挤压“双边实、中间偶现空心断带”物理特征，同时给予外圈外沿结构支撑以保证 360° 印圈不断裂成缺口
            const normR = Math.sqrt(normX * normX + normY * normY)
            if (physCtx.isEllipse) {
                const distFromBorderCenter = Math.abs(normR - 1.0) * avgRadius
                if (distFromBorderCenter <= halfBorderW * 1.08) {
                    // 外圈边缘（尤其最外沿）受印章边框刚性支撑，保持闭合连续
                    inkSupply += 0.14
                    if (hollowRingNorm > 0.05 && distFromBorderCenter < halfBorderW * 0.62) {
                        const coreness = 1.0 - distFromBorderCenter / (halfBorderW * 0.62)
                        const angleWave = noiseMacro.fbm(normX * 1.9 + 5.2, normY * 1.9 - 3.4, 2)
                        const stripNoise = noiseEdge.fbm(gx / (3.4 * pxScale), gy / (3.4 * pxScale), 2)
                        if (angleWave > 0.46) {
                            const hollowEffect =
                                coreness *
                                smoothstep(0.46, 0.76, angleWave) *
                                smoothstep(0.30, 0.76, stripNoise) *
                                hollowRingNorm *
                                0.85
                            inkSupply -= hollowEffect
                        }
                    }
                }
            }

            // 3.4 全局盖章手压偏心梯度场 P(x, y)
            // proj ∈ [-1, 1]：+1 为重压侧，-1 为轻压侧
            const proj = clamp(normX * pressDirX + normY * pressDirY, -1.25, 1.25)
            // 偏心梯度：中低强度时轻压侧适度断笔且保持字迹清晰，高强度时可产生明显半边干枯效果
            let pressure = 0.99 + proj * (0.13 + pressureGradNorm * 0.29) - intensityNorm * 0.19

            // 外缘微弧降压：主要作用于轻压侧底部的细小防伪编码，使其自然出现下半截残缺感
            if (normR > 0.72 && proj < 0.22) {
                const edgeRollOff = smoothstep(0.72, 1.03, normR) * smoothstep(0.22, -0.85, proj)
                pressure -= edgeRollOff * (0.06 + pressureGradNorm * 0.13)
            }

            // 3.5 多尺度连通磨损与纸张表面凹凸接触场 W(x, y)
            // 宏观斑块 (22px) + 中观断笔纹理 (4.6px，制造真实干笔断缺岛屿) + 微观纤维边缘 (1.7px)
            const macroPatch = noiseMacro.fbm(gx / (22 * pxScale), gy / (22 * pxScale), 3)
            const mesoPore = noiseEdge.fbm(gx / (4.6 * pxScale) + 23.4, gy / (4.6 * pxScale) - 11.9, 2)
            const microFiber = noiseMicro.fbm(gx / (1.7 * pxScale), gy / (1.7 * pxScale), 2)

            // 纸张接触阻力：重压区远高于阻力因此 100% 饱满实心；轻压区与纸张凹凸交错产生高对比度干脆断笔（避免雾状粉红半透明渐变）
            const paperResistance =
                0.28 +
                (1.0 - macroPatch) * (0.24 + intensityNorm * 0.38) +
                (1.0 - mesoPore) * (0.20 + intensityNorm * 0.32) +
                (1.0 - microFiber) * (0.08 + intensityNorm * 0.14)

            // 大面积实心块（如中心五角星 sampledInterior > 0.72）储墨丰沛保持饱满实心，而细笔画在轻压区干脆断笔
            const strokeBodyBoost = smoothstep(0.55, 0.95, sampledInterior) * 0.22
            const effectiveDeposit = (inkSupply + strokeBodyBoost) * pressure - paperResistance

            // 3.6 手动点击做旧区域叠加（有机斑块擦除，替代旧版圆洞）
            let manualErase = 0
            if (manualPoints.length > 0) {
                for (let m = 0; m < manualPoints.length; m++) {
                    const pt = manualPoints[m]
                    const mdx = gx - pt.x
                    const mdy = gy - pt.y
                    const distSq = mdx * mdx + mdy * mdy
                    const rSq = pt.radius * pt.radius * 2.2
                    if (distSq < rSq) {
                        const falloff = 1 - Math.sqrt(distSq / rSq)
                        const n = noiseEdge.fbm(gx / (3.2 * pxScale) + pt.seed * 10, gy / (3.2 * pxScale), 2)
                        manualErase += falloff * pt.intensity * (0.45 + n * 0.85)
                    }
                }
            }

            const netInk = effectiveDeposit - manualErase

            // 陡峭物理接触阈值曲线：印面接触到纸张凸起处即着红墨，未接触凹陷处干脆断开留白，消除“喷枪雾化淡粉渐变”假感
            const contactSnap = smoothstep(0.03, 0.115, netInk)
            const transferredAlpha = moldCoverage * (contactSnap > 0 ? (0.22 + 0.78 * contactSnap) : 0)

            const outOffset = (gy * width + gx) * 4
            if (transferredAlpha <= 0.01) {
                data[outOffset + 3] = 0
                continue
            }

            // 3.7 印泥墨层厚度 → 朱红/深绯红/浅橘红物理色彩映射
            // inkThickness ∈ [0, 1.25]：积墨边缘与重压处深沉浓郁，薄墨缺墨边缘偏暖浅朱红
            const inkThickness = clamp(netInk * 1.35 + rimFactor * 0.28, 0, 1.25)

            let r = baseRgb[0]
            let g = baseRgb[1]
            let b = baseRgb[2]

            // 判断是否为红色系印泥（主色 R 显著高于 G/B），若是则施加真实朱红印泥色阶变化
            if (r > g + 60 && r > b + 60) {
                if (inkThickness > 0.78) {
                    // 浓墨/积墨处：略微压暗并偏深朱红
                    const heavy = clamp((inkThickness - 0.78) / 0.47, 0, 1)
                    r = clamp(r + 8 - heavy * 24, 175, 242)
                    g = clamp(Math.max(g, 18) - heavy * 10, 8, 45)
                    b = clamp(Math.max(b, 14) - heavy * 8, 6, 38)
                } else {
                    // 正常至薄墨处：呈现鲜活的正朱红至干笔暖珊瑚红
                    const thin = 1.0 - inkThickness / 0.78
                    r = clamp(r + 12 + thin * 16, 190, 248)
                    g = clamp(Math.max(g, 24) + thin * 34, 16, 92)
                    b = clamp(Math.max(b, 18) + thin * 26, 12, 76)
                }
            } else {
                // 非红色印章（如蓝色公章/黑色章）：同样按墨厚微调明度深浅
                const shade = (inkThickness - 0.65) * 28
                r = clamp(r - shade, 0, 255)
                g = clamp(g - shade, 0, 255)
                b = clamp(b - shade, 0, 255)
            }

            data[outOffset] = Math.round(r)
            data[outOffset + 1] = Math.round(g)
            data[outOffset + 2] = Math.round(b)
            data[outOffset + 3] = Math.round(clamp(transferredAlpha * 255, 0, 255))
        }
    }

    ctx.putImageData(imageData, 0, 0)
}

/**
 * 真实纸张载体、盖章姿态随机形变与相机/扫描光学退化后处理管线
 * 将透明底印章图层合成为如同真实盖在纸上并拍摄/扫描的图像画布
 */
export function renderRealisticStampedDocument(
    stampCanvas: HTMLCanvasElement,
    mmToPixel: number,
    postConfig: IRealisticPostProcess
): HTMLCanvasElement {
    const seed = postConfig.seed ?? (Math.random() * 0.9999 + 0.0001)
    const rng = createSeededRandom(seed)
    const paperNoise = new FastNoise2D(seed * 3.37 + 0.19)

    const pxScale = Math.max(0.5, mmToPixel / 10)
    const extraPadPx = Math.round((postConfig.paddingMm ?? 5.2) * mmToPixel)

    const outW = stampCanvas.width + extraPadPx * 2
    const outH = stampCanvas.height + extraPadPx * 2

    const docCanvas = document.createElement('canvas')
    docCanvas.width = outW
    docCanvas.height = outH
    const docCtx = docCanvas.getContext('2d')
    if (!docCtx) return stampCanvas

    // 1. 生成真实扫描/拍照文档白纸基底（贴近真实合同扫描件的清透自然白，带极细微环境光与纸纤维浮动，非 255 死白也不过灰）
    const baseTint = postConfig.paperTint ?? [
        252 + Math.floor(rng() * 3), // 252~254
        252 + Math.floor(rng() * 3), // 252~254
        250 + Math.floor(rng() * 4)  // 250~253
    ]
    const texStrength = clamp((postConfig.paperTexture ?? 24) / 100, 0, 1)

    const bgImg = docCtx.createImageData(outW, outH)
    const bgData = bgImg.data

    // 随机光照方向
    const lightAngle = rng() * Math.PI * 2
    const lx = Math.cos(lightAngle)
    const ly = Math.sin(lightAngle)

    for (let y = 0; y < outH; y++) {
        const ny = y / outH - 0.5
        for (let x = 0; x < outW; x++) {
            const nx = x / outW - 0.5
            // 环境柔和明暗梯度
            const grad = (nx * lx + ny * ly) * 5.5 * texStrength
            // 纸张中低频起伏与高频纤维颗粒
            const fiberLow = (paperNoise.noise(x / (24 * pxScale), y / (24 * pxScale))) * 2.2 * texStrength
            const fiberHigh = (paperNoise.noise(x / (2.4 * pxScale) + 17.1, y / (2.4 * pxScale))) * 1.6 * texStrength
            const delta = grad + fiberLow + fiberHigh

            const idx = (y * outW + x) * 4
            bgData[idx] = clamp(Math.round(baseTint[0] + delta), 232, 255)
            bgData[idx + 1] = clamp(Math.round(baseTint[1] + delta), 231, 255)
            bgData[idx + 2] = clamp(Math.round(baseTint[2] + delta - 0.3), 229, 255)
            bgData[idx + 3] = 255
        }
    }
    docCtx.putImageData(bgImg, 0, 0)

    // 2. 在独立图层应用盖章几何姿态（随机旋转角、中心微偏移、按压/拍摄微非正圆形变）
    const inkLayer = document.createElement('canvas')
    inkLayer.width = outW
    inkLayer.height = outH
    const inkCtx = inkLayer.getContext('2d')
    if (!inkCtx) return stampCanvas

    let rotDeg = postConfig.rotationAngle
    if (rotDeg === undefined) {
        const range = postConfig.rotationRange ?? 15
        if (range > 0) {
            // 避免接近 0° 的死板水平，取 [2.5°, range°] 随机正负倾角
            const minAngle = Math.min(2.5, range * 0.35)
            const mag = minAngle + rng() * Math.max(0, range - minAngle)
            rotDeg = (rng() < 0.5 ? -1 : 1) * mag
        } else {
            rotDeg = 0
        }
    }
    const rotRad = (rotDeg * Math.PI) / 180

    const jitterPx = (postConfig.offsetJitterMm ?? 1.2) * mmToPixel
    const offsetX = (rng() - 0.5) * 2 * jitterPx
    const offsetY = (rng() - 0.5) * 2 * jitterPx

    const scaleX = postConfig.scaleX ?? (0.986 + rng() * 0.028)
    const scaleY = postConfig.scaleY ?? (0.986 + rng() * 0.028)
    const skewX = postConfig.skewX ?? ((rng() - 0.5) * 0.022)
    const skewY = postConfig.skewY ?? ((rng() - 0.5) * 0.022)

    inkCtx.save()
    inkCtx.translate(outW / 2 + offsetX, outH / 2 + offsetY)
    inkCtx.transform(scaleX, skewY, skewX, scaleY, 0, 0)
    inkCtx.rotate(rotRad)
    inkCtx.drawImage(stampCanvas, -stampCanvas.width / 2, -stampCanvas.height / 2)
    inkCtx.restore()

    // 3. 印油与纸张纤维吸收混合（薄墨处透出底层纸张纹理，边缘呈真实浸润态）
    const inkImg = inkCtx.getImageData(0, 0, outW, outH)
    const inkData = inkImg.data
    const mergedImg = docCtx.getImageData(0, 0, outW, outH)
    const mergedData = mergedImg.data

    for (let i = 0; i < mergedData.length; i += 4) {
        const a = inkData[i + 3] / 255
        if (a <= 0.002) continue

        const pr = mergedData[i]
        const pg = mergedData[i + 1]
        const pb = mergedData[i + 2]

        // 纸张明度调制因子：让纸张微观明暗自然透入印泥层
        const paperModR = pr / 252
        const paperModG = pg / 251
        const paperModB = pb / 249

        const ir = inkData[i] * clamp(paperModR, 0.9, 1.03)
        const ig = inkData[i + 1] * clamp(paperModG, 0.9, 1.03)
        const ib = inkData[i + 2] * clamp(paperModB, 0.9, 1.03)

        mergedData[i] = Math.round(pr * (1 - a) + ir * a)
        mergedData[i + 1] = Math.round(pg * (1 - a) + ig * a)
        mergedData[i + 2] = Math.round(pb * (1 - a) + ib * a)
    }

    // 4. 光学镜头/扫描仪退化链（微离焦模糊 PSF + 红通道微扩散 + 传感器微底噪）
    const defocusSigma = (postConfig.defocusBlur ?? 0.56) * pxScale
    const chromaSpread = (postConfig.chromaticSpread ?? 0.22) * pxScale
    const sensorNoiseAmp = postConfig.sensorNoise ?? 1.45

    if (defocusSigma > 0.05) {
        const totalPx = outW * outH
        const chR = new Float32Array(totalPx)
        const chG = new Float32Array(totalPx)
        const chB = new Float32Array(totalPx)

        for (let p = 0; p < totalPx; p++) {
            const idx = p * 4
            chR[p] = mergedData[idx]
            chG[p] = mergedData[idx + 1]
            chB[p] = mergedData[idx + 2]
        }

        const blurR = blurFloatChannel(chR, outW, outH, defocusSigma)
        // 绿蓝吸收通道略带极微弱色散柔化，贴近真实红章在 CMOS/扫描仪传感器下的边缘过渡
        const blurG = blurFloatChannel(chG, outW, outH, defocusSigma + chromaSpread)
        const blurB = blurFloatChannel(chB, outW, outH, defocusSigma + chromaSpread)

        for (let p = 0; p < totalPx; p++) {
            // 近似高斯传感器读出噪声（亮度噪声为主，辅以极微弱色度噪声）
            const lumaN = ((rng() + rng() + rng()) / 3 - 0.5) * 2 * sensorNoiseAmp * 1.7
            const chromaNR = (rng() - 0.5) * sensorNoiseAmp * 0.7
            const chromaNB = (rng() - 0.5) * sensorNoiseAmp * 0.7

            const idx = p * 4
            mergedData[idx] = clamp(Math.round(blurR[p] + lumaN + chromaNR), 0, 255)
            mergedData[idx + 1] = clamp(Math.round(blurG[p] + lumaN), 0, 255)
            mergedData[idx + 2] = clamp(Math.round(blurB[p] + lumaN + chromaNB), 0, 255)
        }
    } else if (sensorNoiseAmp > 0.05) {
        for (let i = 0; i < mergedData.length; i += 4) {
            const lumaN = ((rng() + rng()) * 0.5 - 0.5) * 2 * sensorNoiseAmp * 1.5
            mergedData[i] = clamp(Math.round(mergedData[i] + lumaN), 0, 255)
            mergedData[i + 1] = clamp(Math.round(mergedData[i + 1] + lumaN), 0, 255)
            mergedData[i + 2] = clamp(Math.round(mergedData[i + 2] + lumaN), 0, 255)
        }
    }

    docCtx.putImageData(mergedImg, 0, 0)
    return docCanvas
}
