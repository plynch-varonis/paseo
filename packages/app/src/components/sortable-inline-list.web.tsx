import { useCallback, useLayoutEffect, useMemo, useRef, type ReactElement } from "react";
import type { LayoutChangeEvent } from "react-native";
import { SortableContext, horizontalListSortingStrategy, useSortable } from "@dnd-kit/sortable";
import type { DraggableRenderItemInfo } from "./draggable-list.types";
import type {
  SortableInlineItemStyle,
  SortableInlineListProps,
} from "./sortable-inline-list.types";

export type { SortableInlineItemStyle } from "./sortable-inline-list.types";

function SortableItem<T>({
  id,
  item,
  index,
  renderItem,
  activeId,
  itemData,
  externalDndContext,
  itemStyle,
  onItemLayout,
}: {
  id: string;
  item: T;
  index: number;
  renderItem: (info: DraggableRenderItemInfo<T>) => ReactElement;
  activeId: string | null;
  itemData?: Record<string, unknown>;
  externalDndContext: boolean;
  itemStyle?: SortableInlineItemStyle;
  onItemLayout?: (id: string, event: LayoutChangeEvent) => void;
}): ReactElement {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, isDragging } = useSortable({
    id,
    disabled: !externalDndContext,
    data: itemData,
  });
  const elementRef = useRef<HTMLDivElement | null>(null);
  const attachRef = useCallback(
    (node: HTMLDivElement | null) => {
      elementRef.current = node;
      setNodeRef(node);
    },
    [setNodeRef],
  );

  useLayoutEffect(() => {
    if (!onItemLayout) return;
    const node = elementRef.current;
    if (!node) return;
    const report = () => {
      onItemLayout(id, {
        nativeEvent: {
          layout: {
            x: node.offsetLeft,
            y: node.offsetTop,
            width: node.offsetWidth,
            height: node.offsetHeight,
          },
        },
      } as LayoutChangeEvent);
    };
    report();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(report);
    observer.observe(node);
    return () => observer.disconnect();
  }, [id, onItemLayout]);

  const drag = useCallback(() => {
    // dnd-kit handles drag initiation via listeners
    // This is a no-op but matches the mobile API
  }, []);

  // The drag scope draws the insertion marker and the moving chip, so the row stays put.
  const style = useMemo(
    () => ({
      display: "flex" as const,
      flexDirection: "row" as const,
      flexGrow: 0,
      ...itemStyle,
      opacity: isDragging ? 0.3 : 1,
      zIndex: isDragging ? 1000 : 1,
    }),
    [isDragging, itemStyle],
  );

  const info: DraggableRenderItemInfo<T> = {
    item,
    index,
    drag,
    isActive: activeId === id,
    dragHandleProps: {
      attributes: attributes as unknown as Record<string, unknown>,
      listeners: listeners as unknown as Record<string, unknown>,
      setActivatorNodeRef: setActivatorNodeRef as unknown as (node: unknown) => void,
    },
  };

  return (
    <div ref={attachRef} style={style}>
      {renderItem(info)}
    </div>
  );
}

export function SortableInlineList<T>({
  data,
  keyExtractor,
  renderItem,
  externalDndContext = false,
  activeId = null,
  getItemData,
  itemStyle,
  onItemLayout,
}: SortableInlineListProps<T>): ReactElement {
  const ids = useMemo(
    () => data.map((item, index) => keyExtractor(item, index)),
    [data, keyExtractor],
  );

  return (
    <SortableContext items={ids} strategy={horizontalListSortingStrategy}>
      {data.map((item, index) => {
        const id = keyExtractor(item, index);
        return (
          <SortableItem
            key={id}
            id={id}
            item={item}
            index={index}
            renderItem={renderItem}
            activeId={activeId}
            itemData={getItemData?.(item, index)}
            externalDndContext={externalDndContext}
            itemStyle={itemStyle}
            onItemLayout={onItemLayout}
          />
        );
      })}
    </SortableContext>
  );
}
