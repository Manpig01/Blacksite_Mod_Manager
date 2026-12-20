import { useEffect } from 'react';
import { NavTabId } from '../components/Sidebar';

const TAB_HOTKEY_MAP: Record<string, NavTabId> = {
  '1': 'browse',
  '2': 'addons',
  '3': 'installed',
  '4': 'settings',
};

interface UseKeyboardShortcutsOptions {
  onSelectTab: (tab: NavTabId) => void;
  onDismissModal?: () => boolean;
  onOpenShortcutsModal?: () => void;
}

/**
 * Global power-user keyboard shortcuts for Blacksite Mod Manager:
 * - '?' (outside inputs): Open Keyboard Shortcuts cheat sheet
 * - '/' (outside inputs): Focus active view's search input ([data-global-search="true"])
 * - Alt + 1..4: Switch between Browse, Addons, Installed, and Settings
 * - Escape: Dismiss active modal/drawer or blur focused input
 */
export function useKeyboardShortcuts({
  onSelectTab,
  onDismissModal,
  onOpenShortcutsModal,
}: UseKeyboardShortcutsOptions): void {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tagName = target?.tagName?.toUpperCase() || '';
      const isEditable =
        tagName === 'INPUT' ||
        tagName === 'TEXTAREA' ||
        tagName === 'SELECT' ||
        Boolean(target?.isContentEditable);

      if (e.key === 'Escape') {
        if (onDismissModal && onDismissModal()) {
          e.preventDefault();
          return;
        }
        if (isEditable && target) {
          target.blur();
          return;
        }
      }

      if (!isEditable && !e.ctrlKey && !e.metaKey && !e.altKey) {
        if (e.key === '?') {
          if (onOpenShortcutsModal) {
            e.preventDefault();
            onOpenShortcutsModal();
          }
          return;
        }

        if (e.key === '/') {
          const searchInput = document.querySelector<HTMLInputElement>(
            'input[data-global-search="true"]'
          );
          if (searchInput) {
            e.preventDefault();
            searchInput.focus();
            searchInput.select();
          }
          return;
        }
      }

      if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey) {
        const targetTab = TAB_HOTKEY_MAP[e.key];
        if (targetTab) {
          e.preventDefault();
          onSelectTab(targetTab);
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onSelectTab, onDismissModal, onOpenShortcutsModal]);
}
