<script lang="ts">  import { Button, Dialog, Icon, Select, TextFieldOutlined } from "m3-svelte";
  import iconAdd from "@ktibow/iconset-material-symbols/add";
  import iconCopy from "@ktibow/iconset-material-symbols/content-copy";
  import iconEdit from "@ktibow/iconset-material-symbols/edit";
  import { commands } from "../lib/commands";
  import type { Connection, SettingInfo } from "../lib/api";
  import { reportError, reportSuccess, runAction } from "../lib/feedback";
  import type { ConnectionGroupConfig } from "../lib/settingsConnections";
  import ConfirmDeleteDialog from "./ConfirmDeleteDialog.svelte";
  import DataList from "./DataList.svelte";
  import DeleteIconButton from "./DeleteIconButton.svelte";
  import SecretField from "./SecretField.svelte";
  interface Props {
    config: ConnectionGroupConfig;
    connections: Connection[];
    changed: (setting: SettingInfo) => Promise<void> | void;
  }
  let { config, connections, changed }: Props = $props();
  const {
    settingKey,
    presets,
    providerIds,
    noun,
    header,
    empty,
    icon,
    label,
    subtitle,
    formOf,
    build,
    verify,
    uniqueProvider = false,
    allowDuplicate = true,
    removeNote,
  } = config;
  let dialogOpen = $state(false);
  let editingId = $state<string | null>(null);
  let form = $state<Record<string, string>>(blankForm(""));
  let saving = $state(false);
  let testing = $state<string | null>(null);
  let deleteTarget = $state<Connection | null>(null);
  let confirmingDelete = $state(false);
  const availableProviders = $derived(
    uniqueProvider
      ? providerIds.filter((provider) => !connections.some((entry) => entry.provider === provider))
      : providerIds,
  );
  const providerOptions = $derived(
    availableProviders.map((provider) => ({ text: presets[provider].label, value: provider })),
  );
  const preset = $derived(presets[form.provider ?? ""]);
  const hasModel = $derived((preset?.models?.length ?? 0) > 0);
  const original = $derived(
    editingId ? (connections.find((entry) => entry.id === editingId) ?? null) : null,
  );
  const unchanged = $derived(
    original !== null && JSON.stringify(form) === JSON.stringify(formOf(original as never)),
  );
  const formValid = $derived.by(() => {
    if (!form.baseUrl?.trim()) return false;
    if (hasModel && !form.model?.trim()) return false;
    if (preset?.accountScoped && !form.accountId?.trim()) return false;
    return true;
  });
  const canSave = $derived(!saving && formValid && !unchanged);
  function blankForm(provider: string): Record<string, string> {
    const entry = presets[provider];
    return {
      provider,
      model: entry?.defaultModel ?? "",
      baseUrl: entry?.defaultBaseUrl ?? "",
      accountId: "",
      apiKey: "",
    };
  }
  function openAdd(): void {
    editingId = null;
    form = blankForm(availableProviders[0] ?? providerIds[0] ?? "");
    dialogOpen = true;
  }
  function openEdit(connection: Connection): void {
    editingId = connection.id;
    form = formOf(connection as never);
    dialogOpen = true;
  }
  function openDuplicate(connection: Connection): void {
    editingId = null;
    form = formOf(connection as never);
    dialogOpen = true;
  }
  function chooseProvider(event: Event): void {
    const target = event.currentTarget as HTMLSelectElement | null;
    if (!target || !providerIds.includes(target.value)) return;
    // Keep the key when switching provider so a typo does not discard it.
    form = { ...blankForm(target.value), apiKey: form.apiKey };
  }
  function formPayload(): Record<string, unknown> {
    const payload: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(form)) {
      if (value.trim()) payload[key] = value.trim();
    }
    return payload;
  }
  function oauthConnected(connection: Connection): boolean {
    return Boolean(connection.accessToken);
  }
  function startOAuth(connection: Connection): void {
    window.location.href = `/redirect/${encodeURIComponent(connection.provider)}?id=${encodeURIComponent(connection.id)}`;
  }
  async function save(): Promise<void> {
    if (!canSave) return;
    const existing = editingId ? connections.find((entry) => entry.id === editingId) : undefined;
    // Keep OAuth tokens that are not part of the editable form.
    const connection = {
      ...(existing ?? {}),
      ...(build(form, editingId ?? crypto.randomUUID()) as object),
    } as Connection;
    const next = editingId
      ? connections.map((entry) => (entry.id === connection.id ? connection : entry))
      : [...connections, connection];
    const saved = await runAction(
      (value) => (saving = value),
      async () => {
        await changed(await commands.settings.set(settingKey, JSON.stringify(next)));
        return connection;
      },
      () => `${label(connection as never)} saved`,
    );
    if (!saved) return;
    dialogOpen = false;
  }
  async function remove(): Promise<void> {
    const target = deleteTarget;
    if (!target || saving) return;
    const next = connections.filter((entry) => entry.id !== target.id);
    const removed = await runAction(
      (value) => (saving = value),
      async () => {
        await changed(await commands.settings.set(settingKey, JSON.stringify(next)));
        return target;
      },
      () => `${label(target as never)} deleted`,
    );
    if (!removed) return;
    confirmingDelete = false;
  }
  async function test(target: Connection | null): Promise<void> {
    testing = target ? target.id : "form";
    try {
      const result = await verify(target ? { id: target.id } : formPayload());
      const name = target ? label(target as never) : (preset?.label ?? "connection");
      if (result.ok) reportSuccess(`${name} ${result.detail}`);
      else reportError(`${name}: ${result.detail}`);
    } catch (error) {
      reportError(error);
    } finally {
      testing = null;
    }
  }
</script>

<article class="setting-row">
  <div class="info">
    <div class="name"><span>{header}</span></div>
  </div>
  <div class="control">
    <Button
      variant="tonal"
      iconType="left"
      onclick={openAdd}
      disabled={uniqueProvider && availableProviders.length === 0}
    >
      <Icon icon={iconAdd} /> Add connection
    </Button>
  </div>
</article>

<DataList items={connections} {empty}>
  {#snippet children(connection)}
    <article class="setting-row">
      <div class="info">
        <div class="name">
          <Icon icon={icon} size={18} />
          <span>{label(connection as never)}</span>
          <span class="provider-tag" data-provider={connection.provider}>
            {presets[connection.provider]?.label ?? connection.provider}
          </span>
        </div>
        <p class="desc muted">{subtitle?.(connection as never)}</p>
      </div>
      <div class="control">
        {#if presets[connection.provider]?.oauth}
          <Button
            variant="tonal"
            title="Authorize this connection through the provider's OAuth redirect"
            onclick={() => startOAuth(connection)}
          >
            {oauthConnected(connection) ? "Reconnect" : "Connect"}
          </Button>
        {/if}
        <Button
          variant="text"
          title="Send a live test request through this connection"
          onclick={() => void test(connection)}
          disabled={testing === connection.id}
        >
          {testing === connection.id ? "Testing…" : "Test"}
        </Button>
        {#if allowDuplicate}
          <Button
            variant="text"
            iconType="full"
            title={`Duplicate ${noun} into the add form`}
            onclick={() => openDuplicate(connection)}
          >
            <Icon icon={iconCopy} />
          </Button>
        {/if}
        <Button
          variant="text"
          iconType="full"
          title={`Edit ${noun}`}
          onclick={() => openEdit(connection)}
        >
          <Icon icon={iconEdit} />
        </Button>
        <DeleteIconButton
          title={`Delete ${noun}`}
          onclick={() => {
            deleteTarget = connection;
            confirmingDelete = true;
          }}
        />
      </div>
    </article>
  {/snippet}
</DataList>

<Dialog headline={editingId ? `Edit ${noun}` : `Add ${noun}`} bind:open={dialogOpen}>
  <div class="form-stack">
    {#if editingId}
      <div class="type-row">
        <span class="muted">Provider</span>
        <span class="provider-tag" data-provider={form.provider}>{preset?.label ?? form.provider}</span>
      </div>
    {:else}
      <Select
        label="Provider"
        options={providerOptions}
        value={form.provider}
        onchange={chooseProvider}
      />
    {/if}
    {#if hasModel}
      <TextFieldOutlined
        label="Model"
        bind:value={form.model}
        placeholder={preset?.defaultModel ?? ""}
        enter={() => void save()}
      />
    {/if}
    <TextFieldOutlined
      label={preset?.endpointLabel ?? "API base URL"}
      bind:value={form.baseUrl}
      placeholder={preset?.defaultBaseUrl ?? ""}
      enter={() => void save()}
    />
    {#if preset?.accountScoped}
      <TextFieldOutlined
        label="Account ID"
        bind:value={form.accountId}
        enter={() => void save()}
      />
    {/if}
    {#if preset?.apiKey !== false}
      <SecretField label="API key" bind:value={form.apiKey} enter={() => void save()} />
    {/if}
  </div>
  {#snippet buttons()}
    <Button
      variant="text"
      onclick={() => void test(null)}
      disabled={testing === "form" || !formValid}
    >
      {testing === "form" ? "Testing…" : "Test"}
    </Button>
    <Button variant="text" onclick={() => (dialogOpen = false)} disabled={saving}>Cancel</Button>
    <Button variant="filled" onclick={() => void save()} disabled={!canSave}>Save</Button>
  {/snippet}
</Dialog>

<ConfirmDeleteDialog
  bind:open={confirmingDelete}
  headline={`Delete this ${noun}?`}
  message={`Connection "${deleteTarget ? label(deleteTarget as never) : ""}" will be removed.${
    removeNote ? ` ${removeNote}` : ""
  }`}
  busy={saving}
  onconfirm={() => void remove()}
  oncancel={() => (confirmingDelete = false)}
/>


