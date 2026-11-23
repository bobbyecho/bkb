import { useRef } from 'react';
import type { ReactNode, RefObject } from 'react';
import { Button, IconButton } from './ui/Button';
import { Splitter } from './ui/Splitter';
import { DRAWER_HEIGHT } from './use-workbench';
import type { DrawerTab, WorkbenchLayout } from './use-workbench';
import { DEVICE_PANEL_WIDTH } from './presentation-schema';
import type { DevicePanel } from './use-device-panel';

const drawerTabs: { tab: DrawerTab; label: string }[] = [
  { tab: 'console', label: 'Console' },
  { tab: 'network', label: 'Network' },
  { tab: 'renders', label: 'Re-renders' },
];

type Update = (change: Partial<WorkbenchLayout>) => void;

// Places the active tool, the bottom drawer and the right device dock. Each region
// scrolls on its own; the shell owns pane sizes.
export function Workbench({
  layout,
  update,
  mainTab,
  main,
  drawer,
  dock,
  panel,
}: {
  layout: WorkbenchLayout;
  update: Update;
  mainTab: string;
  main: ReactNode;
  drawer: (tab: DrawerTab) => ReactNode;
  dock: ReactNode;
  panel: DevicePanel;
}): React.JSX.Element {
  const root = useRef<HTMLDivElement>(null);
  const column = useRef<HTMLDivElement>(null);
  return (
    <div className="workbench" ref={root} data-dock={panel.visible}>
      <div
        className="workbench-column"
        ref={column}
        style={
          layout.drawer
            ? { gridTemplateRows: `minmax(0, 1fr) var(--splitter-hit) ${layout.drawerHeight}px` }
            : undefined
        }
      >
        {main}
        {layout.drawer && (
          <DrawerPane
            layout={layout}
            update={update}
            mainTab={mainTab}
            column={column}
            render={drawer}
          />
        )}
      </div>
      {panel.visible && <DockPane panel={panel} root={root} content={dock} />}
    </div>
  );
}

function DrawerPane({
  layout,
  update,
  mainTab,
  column,
  render,
}: {
  layout: WorkbenchLayout;
  update: Update;
  mainTab: string;
  column: RefObject<HTMLDivElement | null>;
  render: (tab: DrawerTab) => ReactNode;
}): React.JSX.Element {
  const tabs = drawerTabs.filter((entry) => entry.tab !== mainTab);
  const tab = tabs.some((entry) => entry.tab === layout.drawerTab)
    ? layout.drawerTab
    : (tabs[0]?.tab ?? 'console');
  return (
    <>
      <Splitter
        label="Drawer height"
        controls="workbench-drawer"
        orientation="horizontal"
        value={layout.drawerHeight}
        min={DRAWER_HEIGHT.min}
        max={DRAWER_HEIGHT.max}
        step={24}
        valueText={`${Math.round(layout.drawerHeight)} pixels`}
        fromPointer={(event) => {
          const bounds = column.current?.getBoundingClientRect();
          return bounds ? bounds.bottom - event.clientY : undefined;
        }}
        change={(drawerHeight) => update({ drawerHeight })}
      />
      <section id="workbench-drawer" className="workbench-drawer" aria-label="Drawer">
        <div className="drawer-tabs" role="tablist" aria-label="Drawer tools">
          {tabs.map((entry) => (
            <Button
              key={entry.tab}
              variant="ghost"
              size="compact"
              role="tab"
              aria-selected={entry.tab === tab}
              onClick={() => update({ drawerTab: entry.tab })}
            >
              {entry.label}
            </Button>
          ))}
          <CloseButton label="Close drawer" close={() => update({ drawer: false })} />
        </div>
        <div className="drawer-content" role="tabpanel">
          {render(tab)}
        </div>
      </section>
    </>
  );
}

function DockPane({
  panel,
  root,
  content,
}: {
  panel: DevicePanel;
  root: RefObject<HTMLDivElement | null>;
  content: ReactNode;
}): React.JSX.Element {
  return (
    <>
      <Splitter
        label="Device dock width"
        controls="device-dock"
        orientation="vertical"
        value={panel.width}
        min={DEVICE_PANEL_WIDTH.min}
        max={DEVICE_PANEL_WIDTH.max}
        step={24}
        valueText={`${Math.round(panel.width)} pixels`}
        fromPointer={(event) => {
          const bounds = root.current?.getBoundingClientRect();
          return bounds ? bounds.right - event.clientX : undefined;
        }}
        change={panel.setWidth}
      />
      <aside
        id="device-dock"
        className="device-dock"
        aria-label="Device dock"
        style={{ inlineSize: panel.width }}
      >
        <CloseButton label="Close device dock" close={() => panel.setOpen(false)} />
        {content}
      </aside>
    </>
  );
}

function CloseButton({ label, close }: { label: string; close: () => void }): React.JSX.Element {
  return (
    <IconButton label={label} variant="ghost" size="compact" className="pane-close" onClick={close}>
      <span aria-hidden="true">×</span>
    </IconButton>
  );
}
