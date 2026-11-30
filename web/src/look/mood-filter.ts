import { ColorMatrixFilter, type Container } from 'pixi.js';
import { sceneMatrix, type Mood } from './moods';

/**
 * One colour-matrix filter on the office scene container (never per sprite). Natural removes
 * it, so the default office costs nothing extra. The filter renders at the screen's resolution,
 * so the pixel art stays sharp on high-density displays.
 */
export class MoodFilter {
  private filter: ColorMatrixFilter | null = null;
  private current: Mood = 'natural';
  private dim = false;

  constructor(private readonly scene: Container) {}

  get mood(): Mood {
    return this.current;
  }

  /** The matrix the scene is drawn with now (null: no filter), for the e2e hook. */
  get matrix(): readonly number[] | null {
    return this.filter && this.scene.filters?.length ? [...this.filter.matrix] : null;
  }

  /** Over the daily budget: the lights dim slightly, on top of any mood. */
  setDim(on: boolean): void {
    if (on === this.dim) return;
    this.dim = on;
    this.set(this.current);
  }

  set(mood: Mood): void {
    this.current = mood;
    const matrix = sceneMatrix(mood, this.dim);
    if (!matrix) {
      this.scene.filters = [];
      return;
    }
    this.filter ??= new ColorMatrixFilter({ resolution: 'inherit', antialias: 'off' });
    this.filter.matrix = [...matrix] as ColorMatrixFilter['matrix'];
    this.scene.filters = [this.filter];
  }
}
