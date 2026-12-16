// What the report scripts share in the browser. They run as plain <script> files, so they can't import it.

interface ReportChart {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  data: { labels: string[]; datasets: { label?: string; data: number[] }[] };
  clear(): void;
  stop(): void;
  update(mode?: string): void;
}

/** The part of Chart.js (qa-reports/assets/chart.umd.js) that the reports use. */
declare const Chart: {
  new (canvas: Element | null, config: object): ReportChart;
  prototype: ReportChart;
  getChart(canvas: Element): ReportChart | undefined;
  // Deeply nested settings that the library types loosely too
  defaults: any;
};

interface ReportTile {
  status: string;
  label: string;
  el: HTMLElement;
}

interface ReportTools {
  $<T extends Element = HTMLElement>(selector: string, from?: ParentNode): T;
  $$<T extends Element = HTMLElement>(selector: string, from?: ParentNode): T[];
  make<K extends keyof HTMLElementTagNameMap>(tag: K, props?: object, ...children: (Node | string)[]): HTMLElementTagNameMap[K];
  addTiles(items: ReportTile[], scope?: ParentNode): void;
  animate: boolean;
}

interface Window {
  Chart?: typeof Chart;
  /** From qa-reports/assets/modules.js: name and path of every page in the "Modules" menu. */
  reportModules?: [name: string, path: string][];
  /** Only in the common report: draws the charts of one module. */
  moduleCharts?: Record<string, () => void>;
  reportTools: ReportTools;
  /** Only in module pages that still have their own search box. */
  filterTests?: () => void;
}
