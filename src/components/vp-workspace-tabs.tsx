import { useState, type ReactNode } from 'react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

type Workspace = { id: string; label: string; content: ReactNode };
/** Lazy mount once per scope; keep visited forms mounted so a tab switch does not discard edits. */
export function VpWorkspaceTabs({ items, label, disabled = false, keepAll = false }: {
  items: Workspace[]; label: string; disabled?: boolean; keepAll?: boolean;
}) {
  const [selected, setSelected] = useState(items[0]?.id ?? '');
  const [visited, setVisited] = useState<string[]>([]);
  const active = items.some(item => item.id === selected) ? selected : (items[0]?.id ?? '');
  if (!active) return null;
  return <Tabs value={active} onValueChange={id => {
    if (disabled || !items.some(item => item.id === id)) return;
    setVisited(old => Array.from(new Set([...old, active, id])));
    setSelected(id);
  }} className="vp-task-tabs min-w-0 w-full">
    <TabsList aria-label={label} className="mb-1 h-auto w-full justify-start gap-1 rounded-lg p-1">
      {items.map(item => <TabsTrigger key={item.id} value={item.id} disabled={disabled && item.id !== active} className="min-h-10 px-3 text-xs lg:min-h-8 sm:text-sm">{item.label}</TabsTrigger>)}
    </TabsList>
    {items.map(item => (keepAll || active === item.id || visited.includes(item.id)) &&
      <TabsContent key={item.id} value={item.id} forceMount style={active === item.id ? undefined : { display: 'none' }} className="mt-2 min-w-0 data-[state=inactive]:hidden">
        {item.content}
      </TabsContent>)}
  </Tabs>;
}
