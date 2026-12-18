<template>
  <div class="control-group">
    <div class="group-header" @click="toggleExpanded">
      <h3>
        {{ t('stamp.aging.title') }}
        <span class="expand-icon" :class="{ expanded }">▼</span>
      </h3>
    </div>
    <div class="group-content" v-show="expanded">
      <!-- 文本/选择类设置 -->
      <div class="settings-section">
        <label class="checkbox-label">
          <input
            type="checkbox"
            :checked="config.agingEffect.applyAging"
            @change="updateAgingEffect"
          />
          {{ t('stamp.aging.enable') }}
        </label>
        <label v-if="config.drawStar.drawStar" class="checkbox-label">
          <input
            type="checkbox"
            :checked="config.drawStar.drawAging ?? false"
            @change="updateStarAging"
          />
          五角星做旧效果
        </label>
        <label class="checkbox-label">
          <input
            type="checkbox"
            :checked="config.openManualAging"
            @change="updateManualAging"
          />
          {{ t('stamp.aging.manual') }}
        </label>
        <label class="checkbox-label">
          <input
            type="checkbox"
            :checked="config.realisticPostProcess?.enable ?? false"
            @change="updateRealisticEnable"
          />
          真实纸张与拍照成像导出（倾斜/微离焦/纸纹）
        </label>
        <button @click="refreshAgingEffect" class="refresh-button">
          {{ t('stamp.aging.refresh') }}
        </button>
      </div>

      <!-- 拖动条类设置 -->
      <div v-if="config.agingEffect.applyAging || (config.drawStar.drawStar && config.drawStar.drawAging)" class="range-section">
        <!-- 全局做旧设置 -->
        <div v-if="config.agingEffect.applyAging" class="range-item">
          <div class="range-header">
            <span class="range-label-text">{{ t('stamp.aging.intensity') }}</span>
            <span class="range-value-display">[ {{ config.agingEffect.agingIntensity }}% ]</span>
          </div>
          <div class="range-container">
            <button type="button" class="range-btn" @click.stop="adjustIntensity(-0.1)">◀</button>
            <input
              type="range"
              :value="config.agingEffect.agingIntensity"
              min="0"
              max="100"
              step="0.1"
              @input="updateAgingIntensity"
            />
            <button type="button" class="range-btn" @click.stop="adjustIntensity(0.1)">▶</button>
          </div>
        </div>

        <!-- 物理印泥与手压梯度高级参数 -->
        <div v-if="config.agingEffect.applyAging && config.agingEffect.agingMode !== 'legacy'" class="range-item">
          <div class="range-header">
            <span class="range-label-text">手压偏心轻重梯度</span>
            <span class="range-value-display">[ {{ config.agingEffect.pressureGradient ?? 55 }}% ]</span>
          </div>
          <div class="range-container">
            <input
              type="range"
              :value="config.agingEffect.pressureGradient ?? 55"
              min="0"
              max="100"
              step="1"
              @input="updatePhysicalField('pressureGradient', $event)"
            />
          </div>
        </div>
        <div v-if="config.agingEffect.applyAging && config.agingEffect.agingMode !== 'legacy'" class="range-item">
          <div class="range-header">
            <span class="range-label-text">印油浸润饱满度</span>
            <span class="range-value-display">[ {{ config.agingEffect.inkWetness ?? 58 }}% ]</span>
          </div>
          <div class="range-container">
            <input
              type="range"
              :value="config.agingEffect.inkWetness ?? 58"
              min="0"
              max="100"
              step="1"
              @input="updatePhysicalField('inkWetness', $event)"
            />
          </div>
        </div>
        <div v-if="config.agingEffect.applyAging && config.agingEffect.agingMode !== 'legacy'" class="range-item">
          <div class="range-header">
            <span class="range-label-text">毛细渗墨与外圈压痕</span>
            <span class="range-value-display">[ {{ config.agingEffect.edgeBleed ?? 52 }}% ]</span>
          </div>
          <div class="range-container">
            <input
              type="range"
              :value="config.agingEffect.edgeBleed ?? 52"
              min="0"
              max="100"
              step="1"
              @input="updateEdgeAndHollow($event)"
            />
          </div>
        </div>

        <!-- 五角星做旧设置项 -->
        <div v-if="config.drawStar.drawStar && config.drawStar.drawAging" class="range-item-divider" style="margin: 8px 0; border-top: 1px dashed #e5e7eb;"></div>
        <div v-if="config.drawStar.drawStar && config.drawStar.drawAging" class="range-item">
          <div class="range-header">
            <span class="range-label-text">五角星做旧强度</span>
            <span class="range-value-display">[ {{ config.drawStar.agingIntensity ?? 50 }} ]</span>
          </div>
          <div class="range-container">
            <button type="button" class="range-btn" @click.stop="adjustStarIntensity(-1)">◀</button>
            <input
              type="range"
              :value="config.drawStar.agingIntensity ?? 50"
              min="0"
              max="5000"
              step="1"
              @input="updateStarAgingIntensity"
            />
            <button type="button" class="range-btn" @click.stop="adjustStarIntensity(1)">▶</button>
          </div>
        </div>
        <div v-if="config.drawStar.drawStar && config.drawStar.drawAging" class="range-item">
          <div class="range-header">
            <span class="range-label-text">五角星做旧噪点大小 (mm)</span>
            <span class="range-value-display">[ {{ (config.drawStar.agingNoiseSize ?? 0.15).toFixed(2) }} ]</span>
          </div>
          <div class="range-container">
            <button type="button" class="range-btn" @click.stop="adjustStarNoiseSize(-0.01)">◀</button>
            <input
              type="range"
              :value="config.drawStar.agingNoiseSize ?? 0.15"
              min="0.05"
              max="0.5"
              step="0.01"
              @input="updateStarAgingNoiseSize"
            />
            <button type="button" class="range-btn" @click.stop="adjustStarNoiseSize(0.01)">▶</button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { IDrawStampConfig } from '../../../DrawStampTypes'

const { t } = useI18n()

const props = defineProps<{
  expanded: boolean
  config: IDrawStampConfig
}>()

const emit = defineEmits<{
  (e: 'update:expanded', value: boolean): void
  (e: 'update-config', updater: (config: IDrawStampConfig) => void): void
  (e: 'refresh-aging-effect'): void
}>()

const toggleExpanded = () => {
  emit('update:expanded', !props.expanded)
}

const updateAgingEffect = (event: Event) => {
  const checked = (event.target as HTMLInputElement).checked
  emit('update-config', (config) => {
    config.agingEffect.applyAging = checked
  })
  emit('refresh-aging-effect')
}

const updateManualAging = (event: Event) => {
  const checked = (event.target as HTMLInputElement).checked
  emit('update-config', (config) => {
    config.openManualAging = checked
  })
  emit('refresh-aging-effect')
}

const updateRealisticEnable = (event: Event) => {
  const checked = (event.target as HTMLInputElement).checked
  emit('update-config', (config) => {
    if (!config.realisticPostProcess) {
      config.realisticPostProcess = {
        enable: checked,
        rotationRange: 14,
        paddingMm: 5.2,
        offsetJitterMm: 1.2,
        paperTexture: 42,
        defocusBlur: 0.56,
        chromaticSpread: 0.22,
        sensorNoise: 1.45,
        jpegQuality: 0.88
      }
    } else {
      config.realisticPostProcess.enable = checked
    }
  })
}

const updatePhysicalField = (
  key: 'pressureGradient' | 'inkWetness' | 'edgeBleed' | 'hollowRingStrength' | 'smudgeStrength',
  event: Event
) => {
  const value = Number((event.target as HTMLInputElement).value)
  emit('update-config', (config) => {
    config.agingEffect[key] = value
  })
  emit('refresh-aging-effect')
}

const updateEdgeAndHollow = (event: Event) => {
  const value = Number((event.target as HTMLInputElement).value)
  emit('update-config', (config) => {
    config.agingEffect.edgeBleed = value
    config.agingEffect.hollowRingStrength = value
  })
  emit('refresh-aging-effect')
}

const updateAgingIntensity = (event: Event) => {
  const value = Number((event.target as HTMLInputElement).value)
  emit('update-config', (config) => {
    config.agingEffect.agingIntensity = value
  })
  emit('refresh-aging-effect')
}

const refreshAgingEffect = () => {
  emit('refresh-aging-effect')
}

const adjustIntensity = (delta: number) => {
  emit('update-config', (config) => {
    const newValue = Math.max(0, Math.min(100, config.agingEffect.agingIntensity + delta))
    config.agingEffect.agingIntensity = newValue
  })
  emit('refresh-aging-effect')
}

const updateStarAging = (event: Event) => {
  const checked = (event.target as HTMLInputElement).checked
  emit('update-config', (config) => {
    if (!config.drawStar) config.drawStar = {} as any
    config.drawStar.drawAging = checked
  })
  emit('refresh-aging-effect')
}

const updateStarAgingIntensity = (event: Event) => {
  const value = Number((event.target as HTMLInputElement).value)
  emit('update-config', (config) => {
    config.drawStar.agingIntensity = value
  })
  emit('refresh-aging-effect')
}

const updateStarAgingNoiseSize = (event: Event) => {
  const value = Number((event.target as HTMLInputElement).value)
  emit('update-config', (config) => {
    config.drawStar.agingNoiseSize = value
  })
  emit('refresh-aging-effect')
}

const adjustStarIntensity = (delta: number) => {
  emit('update-config', (config) => {
    const currentValue = config.drawStar.agingIntensity ?? 50
    const newValue = Math.max(0, Math.min(5000, currentValue + delta))
    config.drawStar.agingIntensity = newValue
  })
  emit('refresh-aging-effect')
}

const adjustStarNoiseSize = (delta: number) => {
  emit('update-config', (config) => {
    const currentValue = config.drawStar.agingNoiseSize ?? 0.15
    const newValue = Math.max(0.05, Math.min(0.5, currentValue + delta))
    config.drawStar.agingNoiseSize = Number(newValue.toFixed(2))
  })
  emit('refresh-aging-effect')
}
</script>

<style scoped>
.group-content {
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

/* 文本/选择类设置区域 */
.settings-section {
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.checkbox-label {
  flex-direction: row !important;
  align-items: center;
  cursor: pointer;
  gap: 6px;
}

.checkbox-label input[type='checkbox'] {
  margin: 0;
  cursor: pointer;
}

.refresh-button {
  padding: 6px 12px;
  border: 1px solid #d1d5db;
  border-radius: 4px;
  background-color: #fff;
  color: #374151;
  font-size: 13px;
  cursor: pointer;
  transition: all 0.2s ease;
  align-self: flex-start;
}

.refresh-button:hover {
  background-color: #f3f4f6;
  border-color: #3b82f6;
  color: #3b82f6;
}

/* 拖动条类设置区域 */
.range-section {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding-top: 12px;
  border-top: 1px solid #e5e7eb;
}

/* 拖动条项样式 */
.range-item {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.range-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 2px;
}

.range-label-text {
  font-size: 13px;
  color: #374151;
  font-weight: 500;
}

.range-value-display {
  font-size: 12px;
  color: #6b7280;
  font-family: 'Courier New', monospace;
  font-weight: 500;
}

.range-container {
  display: flex;
  align-items: center;
  gap: 4px;
  width: 100%;
}

.range-btn {
  width: 22px;
  height: 22px;
  padding: 0;
  border: 1px solid #d1d5db;
  border-radius: 3px;
  background-color: #f9fafb;
  color: #6b7280;
  font-size: 10px;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.2s ease;
  flex-shrink: 0;
  line-height: 1;
}

.range-btn:hover {
  background-color: #f3f4f6;
  border-color: #9ca3af;
  color: #374151;
}

.range-btn:active {
  background-color: #e5e7eb;
}

.range-container input[type="range"] {
  flex: 1;
  height: 6px;
  -webkit-appearance: none;
  appearance: none;
  background: #e5e7eb;
  border-radius: 3px;
  outline: none;
}

.range-container input[type="range"]::-webkit-slider-thumb {
  -webkit-appearance: none;
  appearance: none;
  width: 14px;
  height: 14px;
  background: #3b82f6;
  border-radius: 50%;
  cursor: pointer;
  transition: background 0.2s ease;
}

.range-container input[type="range"]::-webkit-slider-thumb:hover {
  background: #2563eb;
}

.range-container input[type="range"]::-moz-range-thumb {
  width: 14px;
  height: 14px;
  background: #3b82f6;
  border-radius: 50%;
  cursor: pointer;
  border: none;
  transition: background 0.2s ease;
}

.range-container input[type="range"]::-moz-range-thumb:hover {
  background: #2563eb;
}
</style>

