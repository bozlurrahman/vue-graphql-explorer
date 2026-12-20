// Plugin entry: `vue-graphql-explorer/plugin` (EXP-16). Everything a plugin package needs, in both Vue builds.
// Plugins use only this entry, never the explorer's internal modules.
export { PLUGIN_API_VERSION } from './types/plugin';
export type {
  AfterResponseHook,
  BeforeRequestHook,
  BodyType,
  ExplorerCommand,
  ExplorerPlugin,
  ExplorerPluginApi,
  ExplorerRequest,
  ExplorerResponse,
  ExplorerToolbarItem,
  ExplorerTreeItem,
  FormField,
  HttpMethod,
  OpenTabOptions,
  PluginTab,
  TabKind,
  TabValues,
} from './types/plugin';
export { BODY_TYPES, HTTP_METHODS } from './lib/http';
export { defineExplorerPlugin } from './plugins/define';
export { isCredentialHeader, stripCredentialHeaders } from './lib/credentials';

// Building blocks, so plugin panels look like the explorer and run on Vue 2.7 and Vue 3.
export { hWithHtml, hWithProps } from './lib/h';
export { vPortal } from './directives/portal';
export { default as ToolTip } from './components/ToolTip.vue';
export { default as UnStyledButton } from './components/UnStyledButton.vue';
export { default as ExplorerDialog } from './components/plugin/ExplorerDialog.vue';
export { default as ExplorerTree } from './components/plugin/ExplorerTree.vue';
export {
  CloseIcon,
  CopyIcon,
  PenIcon,
  PlayIcon,
  PlusIcon,
  StarFilledIcon,
  StarIcon,
  TrashIcon,
} from './components/icons';
