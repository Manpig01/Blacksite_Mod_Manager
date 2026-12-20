import React, { useState, useEffect } from 'react';
import { X, Tag, Plus, Check } from 'lucide-react';
import { InstalledMod, ModTag } from '../types';

interface TagEditorModalProps {
  mod: InstalledMod | null;
  isOpen: boolean;
  onClose: () => void;
  onSaveTags: (modId: string, tags: ModTag[]) => void;
  allExistingTags: ModTag[];
}

const COLOR_PALETTE = [
  { name: 'Emerald', value: '#10B981' },
  { name: 'Amber', value: '#F59E0B' },
  { name: 'Crimson', value: '#EF4444' },
  { name: 'Purple', value: '#8B5CF6' },
  { name: 'Cyan', value: '#06B6D4' },
  { name: 'Indigo', value: '#3B82F6' },
  { name: 'Pink', value: '#EC4899' },
  { name: 'Orange', value: '#D97706' },
  { name: 'Lime', value: '#84CC16' },
  { name: 'Slate', value: '#6B7280' },
];

const PRESET_SUGGESTIONS: { name: string; color: string }[] = [
  { name: 'Essential', color: '#10B981' },
  { name: 'Core AI', color: '#8B5CF6' },
  { name: 'Combat', color: '#EF4444' },
  { name: 'Server', color: '#F59E0B' },
  { name: 'Visuals', color: '#06B6D4' },
  { name: 'Overhaul', color: '#EC4899' },
  { name: 'QoL', color: '#3B82F6' },
  { name: 'Audio', color: '#84CC16' },
  { name: 'Weapons', color: '#D97706' },
];

export const TagEditorModal: React.FC<TagEditorModalProps> = ({
  mod,
  isOpen,
  onClose,
  onSaveTags,
  allExistingTags,
}) => {
  const [currentTags, setCurrentTags] = useState<ModTag[]>([]);
  const [newTagName, setNewTagName] = useState('');
  const [selectedColor, setSelectedColor] = useState(COLOR_PALETTE[0].value);
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => {
    if (mod) {
      setCurrentTags(mod.tags ? [...mod.tags] : []);
      setNewTagName('');
      setErrorMessage('');
      setSelectedColor(COLOR_PALETTE[0].value);
    }
  }, [mod, isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen || !mod) return null;

  const handleAddTag = () => {
    const trimmed = newTagName.trim();
    if (!trimmed) {
      setErrorMessage('Please enter a tag name.');
      return;
    }

    if (currentTags.some((t) => t.name.toLowerCase() === trimmed.toLowerCase())) {
      setErrorMessage('This tag is already added to this mod.');
      return;
    }

    const newTag: ModTag = {
      id: `tag-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      name: trimmed,
      color: selectedColor,
    };

    setCurrentTags((prev) => [...prev, newTag]);
    setNewTagName('');
    setErrorMessage('');
  };

  const handleRemoveTag = (tagId: string) => {
    setCurrentTags((prev) => prev.filter((t) => t.id !== tagId));
  };

  const handleAddExistingOrPreset = (name: string, color: string) => {
    if (currentTags.some((t) => t.name.toLowerCase() === name.toLowerCase())) {
      return;
    }

    const existingMatch = allExistingTags.find(
      (t) => t.name.toLowerCase() === name.toLowerCase()
    );

    const tagToAdd: ModTag = existingMatch
      ? { ...existingMatch }
      : {
          id: `tag-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
          name,
          color,
        };

    setCurrentTags((prev) => [...prev, tagToAdd]);
    setErrorMessage('');
  };

  const handleSaveAndClose = () => {
    onSaveTags(mod.id, currentTags);
    onClose();
  };

  const combinedSuggestions = [...PRESET_SUGGESTIONS];
  allExistingTags.forEach((ext) => {
    if (!combinedSuggestions.some((s) => s.name.toLowerCase() === ext.name.toLowerCase())) {
      combinedSuggestions.push({ name: ext.name, color: ext.color });
    }
  });

  const availableSuggestions = combinedSuggestions.filter(
    (s) => !currentTags.some((t) => t.name.toLowerCase() === s.name.toLowerCase())
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-xs p-4 animate-fade-in"
      onClick={onClose}
    >
      <div
        className="bg-[var(--bg-surface)] border border-[var(--border-strong)] rounded-xl w-full max-w-lg shadow-2xl flex flex-col overflow-hidden text-xs text-[var(--text-primary)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[var(--border-subtle)] bg-[var(--bg-sidebar)] flex items-center justify-between">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-[var(--accent-soft)] border border-[var(--accent-border)] flex items-center justify-center shrink-0">
              <Tag className="w-4 h-4 text-[var(--accent-bright)]" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-[var(--text-primary)]">Manage Mod Tags</h2>
              <p className="text-[11.5px] text-[var(--text-secondary)] truncate max-w-sm">
                {mod.name}
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="text-[var(--text-secondary)] hover:text-[var(--text-primary)] p-1.5 hover:bg-[var(--bg-elevated)] rounded-lg transition-colors cursor-pointer"
            type="button"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-5 space-y-4 overflow-y-auto max-h-[75vh]">
          {/* Currently Applied Tags */}
          <div>
            <span className="font-semibold text-[var(--text-primary)] block mb-2 text-xs">
              Assigned Tags ({currentTags.length})
            </span>

            {currentTags.length === 0 ? (
              <div className="p-4 rounded-xl bg-[var(--bg-input)] border border-[var(--border-subtle)] text-center text-[var(--text-muted)] text-[11.5px]">
                No tags assigned yet. Create one below or pick a quick preset.
              </div>
            ) : (
              <div className="flex flex-wrap gap-2 p-3 bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl">
                {currentTags.map((tag) => (
                  <span
                    key={tag.id}
                    style={{
                      backgroundColor: `${tag.color}20`,
                      borderColor: `${tag.color}55`,
                      color: tag.color,
                    }}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-semibold border transition-all"
                  >
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: tag.color }}
                    />
                    <span>{tag.name}</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveTag(tag.id)}
                      className="p-0.5 rounded-full hover:bg-black/20 opacity-70 hover:opacity-100 transition-opacity cursor-pointer ml-0.5"
                      title="Remove tag"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Create Custom Tag */}
          <div className="bg-[var(--bg-input)] border border-[var(--border-subtle)] rounded-xl p-3.5 space-y-3">
            <span className="font-semibold text-[var(--text-primary)] block text-xs">
              Create Custom Tag
            </span>

            <div className="space-y-1.5">
              <label className="text-[11px] text-[var(--text-secondary)] block">Tag Name</label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={newTagName}
                  onChange={(e) => {
                    setNewTagName(e.target.value);
                    setErrorMessage('');
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddTag();
                    }
                  }}
                  placeholder="e.g. Essential, Performance, Hardcore..."
                  className="flex-1 h-8 bg-[var(--bg-surface)] border border-[var(--border-subtle)] rounded-lg px-3 text-xs text-[var(--text-primary)] placeholder-[var(--text-muted)] focus:outline-none focus:border-[var(--accent-bright)]"
                />

                <button
                  type="button"
                  onClick={handleAddTag}
                  className="h-8 bg-[var(--accent)] hover:bg-[var(--accent-bright)] text-white px-3.5 rounded-lg font-semibold text-xs flex items-center gap-1 transition-colors cursor-pointer shrink-0"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add</span>
                </button>
              </div>
              {errorMessage && (
                <p className="text-[11px] text-[var(--danger-bright)] font-medium">{errorMessage}</p>
              )}
            </div>

            {/* Color Swatches */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label className="text-[11px] text-[var(--text-secondary)]">Accent Color</label>
                {newTagName.trim() && (
                  <div className="flex items-center gap-1.5 text-[11px]">
                    <span className="text-[var(--text-muted)]">Preview:</span>
                    <span
                      style={{
                        backgroundColor: `${selectedColor}22`,
                        borderColor: `${selectedColor}66`,
                        color: selectedColor,
                      }}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full font-semibold border text-[11px]"
                    >
                      <span
                        className="w-1.5 h-1.5 rounded-full"
                        style={{ backgroundColor: selectedColor }}
                      />
                      <span>{newTagName.trim()}</span>
                    </span>
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2 flex-wrap">
                {COLOR_PALETTE.map((c) => {
                  const isSelected = selectedColor === c.value;
                  return (
                    <button
                      key={c.value}
                      type="button"
                      onClick={() => setSelectedColor(c.value)}
                      style={{ backgroundColor: c.value }}
                      className={`w-6 h-6 rounded-full flex items-center justify-center transition-transform cursor-pointer relative ${
                        isSelected
                          ? 'scale-110 ring-2 ring-[var(--text-primary)] ring-offset-2 ring-offset-[var(--bg-input)]'
                          : 'hover:scale-105 opacity-80 hover:opacity-100'
                      }`}
                      title={c.name}
                    >
                      {isSelected && <Check className="w-3.5 h-3.5 text-white drop-shadow" />}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Quick-Add Suggestions */}
          {availableSuggestions.length > 0 && (
            <div>
              <span className="text-[11px] text-[var(--text-secondary)] font-semibold block mb-2">
                Suggested Tags
              </span>
              <div className="flex flex-wrap gap-1.5">
                {availableSuggestions.map((sug) => (
                  <button
                    key={sug.name}
                    type="button"
                    onClick={() => handleAddExistingOrPreset(sug.name, sug.color)}
                    style={{
                      backgroundColor: `${sug.color}15`,
                      borderColor: `${sug.color}40`,
                      color: sug.color,
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border text-[11px] font-medium hover:brightness-115 transition-all cursor-pointer"
                  >
                    <span
                      className="w-1.5 h-1.5 rounded-full"
                      style={{ backgroundColor: sug.color }}
                    />
                    <span>+ {sug.name}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-[var(--border-subtle)] bg-[var(--bg-sidebar)] flex items-center justify-between">
          <span className="text-[11px] text-[var(--text-muted)]">
            Saved locally to your mod list
          </span>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="h-8 bg-[var(--bg-elevated)] hover:bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] px-3 rounded-lg font-medium text-xs cursor-pointer transition-colors"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSaveAndClose}
              className="h-8 bg-[var(--accent)] hover:bg-[var(--accent-bright)] text-white px-4 rounded-lg font-semibold text-xs cursor-pointer transition-colors"
            >
              Save Tags
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
