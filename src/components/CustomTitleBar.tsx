import React, { useState, useEffect } from 'react';
import { Minus, Square, Copy, X, Sun, Moon } from 'lucide-react';
import { getDesktopBridge } from '../services/desktopBridgeService';
import { APP_VERSION_TAG } from '../constants/appVersion';

interface CustomTitleBarProps {
  theme?: 'dark' | 'light';
  onToggleTheme?: () => void;
  onMinimize?: () => void;
  onMaximize?: () => void;
  onClose?: () => void;
}

export const CustomTitleBar: React.FC<CustomTitleBarProps> = ({
  theme = 'dark',
  onToggleTheme,
  onMinimize,
  onMaximize,
  onClose,
}) => {
  const [isMaximized, setIsMaximized] = useState(false);

  useEffect(() => {
    const bridge = getDesktopBridge();
    if (bridge?.windowControl) {
      bridge.windowControl
        .isMaximized()
        .then((max) => {
          setIsMaximized(Boolean(max));
        })
        .catch(() => {});

      if (bridge.windowControl.onMaximizedChange) {
        const cleanup = bridge.windowControl.onMaximizedChange((max) => {
          setIsMaximized(Boolean(max));
        });
        return cleanup;
      }
    }
  }, []);

  const handleMinimize = () => {
    const bridge = getDesktopBridge();
    if (bridge?.windowControl?.minimize) {
      bridge.windowControl.minimize();
      return;
    }
    onMinimize?.();
  };

  const handleMaximize = async () => {
    const bridge = getDesktopBridge();
    if (bridge?.windowControl?.maximize) {
      const result = await bridge.windowControl.maximize();
      setIsMaximized(Boolean(result));
      return;
    }
    onMaximize?.();
  };

  const handleClose = () => {
    const bridge = getDesktopBridge();
    if (bridge?.windowControl?.close) {
      bridge.windowControl.close();
      return;
    }
    if (onClose) {
      onClose();
    } else if (typeof window !== 'undefined') {
      try {
        window.close();
      } catch (_) {}
    }
  };

  const noDragStyle = { WebkitAppRegion: 'no-drag' } as React.CSSProperties;

  return (
    <header
      data-tauri-drag-region
      className="h-[34px] bg-[var(--bg-sidebar)] border-b border-[var(--border-subtle)] pl-3.5 pr-0 flex items-center justify-between select-none shrink-0 relative z-[9999] cursor-default"
      style={{ WebkitAppRegion: 'drag' } as React.CSSProperties}
      onDoubleClick={handleMaximize}
    >
      {/* Subtle window drag caption */}
      <div className="flex items-center gap-2 pointer-events-none">
        <span className="text-[11.5px] font-medium text-[var(--text-muted)] tracking-tight">
          Blacksite Mod Manager
        </span>
        <span className="text-[10.5px] font-mono text-[var(--text-muted)] opacity-75">
          {APP_VERSION_TAG}
        </span>
      </div>

      {/* Right window caption controls */}
      <div className="flex items-center h-full shrink-0" style={noDragStyle}>
        {onToggleTheme && (
          <button
            onClick={onToggleTheme}
            style={noDragStyle}
            className="w-[38px] h-full flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--accent-bright)] hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
            title={`Switch to ${theme === 'light' ? 'Obsidian Dark' : 'Crisp Light'} theme`}
            aria-label={`Switch to ${theme === 'light' ? 'Obsidian Dark' : 'Crisp Light'} theme`}
            type="button"
          >
            {theme === 'light' ? (
              <Moon className="w-3.5 h-3.5" />
            ) : (
              <Sun className="w-3.5 h-3.5" />
            )}
          </button>
        )}

        <button
          onClick={handleMinimize}
          style={noDragStyle}
          className="w-[44px] h-full flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
          title="Minimize"
          aria-label="Minimize window"
          type="button"
        >
          <Minus className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={handleMaximize}
          style={noDragStyle}
          className="w-[44px] h-full flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-elevated)] transition-colors cursor-pointer"
          title={isMaximized ? 'Restore' : 'Maximize'}
          aria-label={isMaximized ? 'Restore window' : 'Maximize window'}
          type="button"
        >
          {isMaximized ? (
            <Copy className="w-3 h-3 rotate-180" />
          ) : (
            <Square className="w-3 h-3" />
          )}
        </button>
        <button
          onClick={handleClose}
          style={noDragStyle}
          className="w-[44px] h-full flex items-center justify-center text-[var(--text-secondary)] hover:text-white hover:bg-[#DC2626] transition-colors cursor-pointer"
          title="Close Blacksite Mod Manager"
          aria-label="Close window"
          type="button"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </header>
  );
};
