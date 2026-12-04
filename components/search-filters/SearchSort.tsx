import { NativeOnlyAnimatedView } from "@/components/ui/native-only-animated-view";
import { isExpoWeb } from "@/lib/expo-platform";
import {
  DEFAULT_SEARCH_SORT,
  SEARCH_SORT_OPTIONS,
  type SearchSort,
  searchSortLabels,
} from "@/lib/search-filters";
import { cn } from "@/lib/utils";
import * as DialogPrimitive from "@rn-primitives/dialog";
import { useRouter } from "expo-router";
import { ArrowUpDown, X } from "lucide-react-native";
import { useRef, useState } from "react";
import { Pressable, type PressableProps, Text, View } from "react-native";
import { SlideInDown, SlideOutDown } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

interface WebRadioKeyEvent {
  readonly key: string;
  readonly preventDefault: () => void;
}

type WebRadioPressableProps = PressableProps & {
  tabIndex?: number;
  onKeyDown?: (event: WebRadioKeyEvent) => void;
};

interface FocusableNode {
  focus?: () => void;
}

interface SearchSortProps {
  readonly sort: SearchSort;
}

export function SearchSortControl({ sort }: SearchSortProps) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [open, setOpen] = useState(false);
  const optionRefs = useRef<(FocusableNode | null)[]>([]);

  const isCustomSort = sort !== DEFAULT_SEARCH_SORT;
  const activeLabel = searchSortLabels[sort];

  const applySort = (nextSort: SearchSort) => {
    if (nextSort === sort) {
      return;
    }

    router.setParams({
      sort: nextSort === DEFAULT_SEARCH_SORT ? undefined : nextSort,
    });
  };

  const handleSelect = (nextSort: SearchSort) => {
    setOpen(false);
    applySort(nextSort);
  };

  const handleOptionKeyDown = (
    index: number,
    option: SearchSort,
    event: WebRadioKeyEvent,
  ) => {
    if (event.key === " " || event.key === "Spacebar") {
      event.preventDefault();
      handleSelect(option);
      return;
    }

    const step =
      event.key === "ArrowDown" || event.key === "ArrowRight"
        ? 1
        : event.key === "ArrowUp" || event.key === "ArrowLeft"
          ? -1
          : 0;

    if (step === 0) {
      return;
    }

    event.preventDefault();
    const nextIndex =
      (index + step + SEARCH_SORT_OPTIONS.length) % SEARCH_SORT_OPTIONS.length;
    const nextOption = SEARCH_SORT_OPTIONS[nextIndex];
    optionRefs.current[nextIndex]?.focus?.();
    applySort(nextOption);
  };

  return (
    <DialogPrimitive.Root open={open} onOpenChange={setOpen}>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityRole="button"
        accessibilityLabel={`Sort vehicles: ${activeLabel}`}
        className={cn(
          "relative h-10 w-10 items-center justify-center rounded-full border bg-white active:bg-gray-100",
          isCustomSort ? "border-gray-900 bg-gray-100" : "border-gray-300",
        )}
      >
        <ArrowUpDown size={18} color="#374151" strokeWidth={2} />
        {isCustomSort ? (
          <View className="absolute right-0.5 top-0.5 h-2.5 w-2.5 rounded-full border-2 border-white bg-gray-900" />
        ) : null}
      </Pressable>

      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay
          className={cn(
            "absolute inset-0 z-50 flex-1 items-center justify-end bg-black/50",
            isExpoWeb && "animate-in fade-in-0 fixed cursor-default",
          )}
          asChild={!isExpoWeb}
        >
          <NativeOnlyAnimatedView
            entering={SlideInDown.duration(250)}
            exiting={SlideOutDown.duration(200)}
            className="w-full"
          >
            <DialogPrimitive.Content
              className="w-full rounded-t-3xl bg-white shadow-lg"
              pointerEvents="auto"
              style={{ paddingBottom: Math.max(insets.bottom, 16) }}
            >
              <View className="items-center pt-2.5">
                <View className="h-1 w-9 rounded-full bg-gray-300" />
              </View>

              <View className="flex-row items-center justify-between border-b border-gray-200 px-6 py-4">
                <DialogPrimitive.Title className="text-lg font-semibold text-gray-900">
                  Sort by
                </DialogPrimitive.Title>
                <DialogPrimitive.Close
                  hitSlop={12}
                  accessibilityLabel="Close sort options"
                  className="p-1"
                >
                  <X size={20} strokeWidth={2} color="#525252" />
                </DialogPrimitive.Close>
              </View>

              <View
                accessibilityRole="radiogroup"
                accessibilityLabel="Sort by"
                className="px-6 py-2"
              >
                {SEARCH_SORT_OPTIONS.map((option, index) => {
                  const selected = option === sort;
                  const isLast = index === SEARCH_SORT_OPTIONS.length - 1;
                  const webRadioProps: Partial<WebRadioPressableProps> =
                    isExpoWeb
                      ? {
                          tabIndex: selected ? 0 : -1,
                          onKeyDown: (event) =>
                            handleOptionKeyDown(index, option, event),
                        }
                      : {};

                  return (
                    <Pressable
                      key={option}
                      ref={(node) => {
                        optionRefs.current[index] =
                          node as unknown as FocusableNode | null;
                      }}
                      onPress={() => handleSelect(option)}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: selected }}
                      {...webRadioProps}
                      className={cn(
                        "flex-row items-center justify-between py-4 active:opacity-70",
                        !isLast && "border-b border-gray-200",
                      )}
                    >
                      <Text
                        className={cn(
                          "text-sm text-gray-900",
                          selected ? "font-semibold" : "font-normal",
                        )}
                      >
                        {searchSortLabels[option]}
                      </Text>
                      <View
                        className={cn(
                          "h-5 w-5 rounded-full",
                          selected
                            ? "border-[5px] border-gray-900"
                            : "border border-gray-400",
                        )}
                      />
                    </Pressable>
                  );
                })}
              </View>
            </DialogPrimitive.Content>
          </NativeOnlyAnimatedView>
        </DialogPrimitive.Overlay>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
