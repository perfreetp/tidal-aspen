/** 应用外壳:球面主视图 + 参数面板 + 空隙清单 */
export class GsApp extends HTMLElement {
  connectedCallback() {
    this.innerHTML = `
      <header>
        <h1>站网布局草案生成与覆盖试算</h1>
        <span class="hint">拖动球面站标可手调(自动锁定) · 点击空隙孔洞/清单高亮断点与相邻站</span>
      </header>
      <main>
        <globe-view></globe-view>
        <aside>
          <param-panel></param-panel>
          <gap-list></gap-list>
        </aside>
      </main>
    `;
  }
}

customElements.define('gs-app', GsApp);
