import { describe, it, expect, vi } from 'vitest'
import {
    createSeededRandom,
    hashStringToSeed,
    FastNoise2D,
    blurFloatChannel,
    parseColorToRgb,
    applyPhysicalStampAging
} from '../StampPhysicsEngine'

describe('StampPhysicsEngine', () => {
    it('produces deterministic random sequences for identical seeds', () => {
        const rng1 = createSeededRandom(0.42)
        const rng2 = createSeededRandom(0.42)
        for (let i = 0; i < 10; i++) {
            expect(rng1()).toBeCloseTo(rng2(), 8)
        }
        expect(hashStringToSeed('轻重玩家（徐州）健身有限公司')).toBe(
            hashStringToSeed('轻重玩家（徐州）健身有限公司')
        )
    })

    it('generates bounded smooth 2D FBM values in [0, 1]', () => {
        const noise = new FastNoise2D(0.77)
        for (let y = 0; y < 10; y++) {
            for (let x = 0; x < 10; x++) {
                const val = noise.fbm(x * 0.2, y * 0.2, 3)
                expect(val).toBeGreaterThanOrEqual(0)
                expect(val).toBeLessThanOrEqual(1)
            }
        }
    })

    it('blurs a single impulse symmetrically while conserving total energy', () => {
        const w = 11
        const h = 11
        const src = new Float32Array(w * h)
        src[5 * w + 5] = 1.0
        const blurred = blurFloatChannel(src, w, h, 1.0)
        const sum = blurred.reduce((a, b) => a + b, 0)
        expect(sum).toBeCloseTo(1.0, 2)
        expect(blurred[5 * w + 4]).toBeCloseTo(blurred[5 * w + 6], 5)
        expect(blurred[4 * w + 5]).toBeCloseTo(blurred[6 * w + 5], 5)
        expect(blurred[5 * w + 5]).toBeLessThan(1.0)
        expect(blurred[5 * w + 5]).toBeGreaterThan(0.1)
    })

    it('parses hex colors accurately', () => {
        expect(parseColorToRgb('#db1f14')).toEqual([219, 31, 20])
        expect(parseColorToRgb('#f00')).toEqual([255, 0, 0])
    })

    it('applies physical stamp aging preserving heavy-pressure solid core while wearing light-pressure side', () => {
        const w = 80
        const h = 80
        const buf = new Uint8ClampedArray(w * h * 4)
        // Fill a horizontal bar across center (y=36..44, x=15..65)
        for (let y = 36; y <= 44; y++) {
            for (let x = 15; x <= 65; x++) {
                const idx = (y * w + x) * 4
                buf[idx] = 219
                buf[idx + 1] = 31
                buf[idx + 2] = 20
                buf[idx + 3] = 255
            }
        }

        const mockCtx = {
            getImageData: vi.fn(() => ({ data: buf, width: w, height: h })),
            putImageData: vi.fn()
        } as unknown as CanvasRenderingContext2D

        applyPhysicalStampAging(
            mockCtx,
            w,
            h,
            {
                applyAging: true,
                agingIntensity: 40,
                agingEffectParams: [],
                agingMode: 'physical',
                seed: 0.333,
                pressureAngle: 0, // Right (+X) heavy, Left (-X) light
                pressureGradient: 80,
                inkWetness: 60,
                edgeBleed: 50
            },
            {
                centerX: 40,
                centerY: 40,
                radiusX: 25,
                radiusY: 25,
                borderWidthPx: 4,
                mmToPixel: 5,
                primaryColor: '#db1f14',
                isEllipse: true
            },
            false
        )

        expect(mockCtx.putImageData).toHaveBeenCalledTimes(1)

        // Compare average alpha on right (heavy press x=52..62) vs left (light press x=18..28)
        let rightAlpha = 0
        let leftAlpha = 0
        for (let y = 38; y <= 42; y++) {
            for (let dx = 0; dx < 10; dx++) {
                rightAlpha += buf[(y * w + (52 + dx)) * 4 + 3]
                leftAlpha += buf[(y * w + (18 + dx)) * 4 + 3]
            }
        }
        expect(rightAlpha).toBeGreaterThan(leftAlpha)
    })
})
