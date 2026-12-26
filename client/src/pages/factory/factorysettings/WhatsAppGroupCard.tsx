import { ErrorText } from "@/components/error-help/ErrorText";
import { useState } from "react";
import { useMutation, useQuery, type UseMutationResult, type UseQueryResult } from "@tanstack/react-query";
import { searchAny } from "@shared/searchNormalization";
import { CheckCircle, Loader2, MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { companyQueryKey } from "@/lib/companyQueryScope";
import { factoryApiRequest } from "@/lib/factoryApi";
import type { WaChat } from "./types";
import { useModuleTranslation } from "@/i18n/moduleCatalog";
import { factorySetupCatalog } from "@/i18n/catalog/factory-setup";
import { saveErrorToast } from "@/lib/saveErrorToast";

type Props = {
  title: string;
  description: string;
  /** Distinguishes the cards' test ids. */
  name: "prod" | "attendance" | "weekly";
  companyId: number | undefined;
  savedGroupId: string;
  chatsPath: string;
  /** Leaves out one-to-one chats. */
  groupsOnly?: boolean;
  savedMessage: string;
  save: (chatId: string) => Promise<unknown>;
};

const isGroup = (chat: WaChat) => chat.id.endsWith("@g.us") || Boolean(chat.type?.toLowerCase().includes("group"));

/** Shows which WhatsApp group receives something, and lets it be changed. Nothing changes until Save. */
export function WhatsAppGroupCard({ title, description, name, savedGroupId, savedMessage, save, ...source }: Props) {
  const { t, tNode } = useModuleTranslation(factorySetupCatalog);
  const { companyId, chatsPath, groupsOnly = false } = source;
  const { toast } = useToast();
  /** The group picked while the picker is open; null when it is closed. */
  const [picked, setPicked] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const chats = useQuery<WaChat[]>({
    queryKey: companyQueryKey(chatsPath, companyId),
    queryFn: async () => (await factoryApiRequest("GET", chatsPath)).json(),
    enabled: picked !== null && Boolean(companyId),
    staleTime: 60_000,
    retry: false,
  });
  const close = () => {
    setPicked(null);
    setSearch("");
  };
  const mutation = useMutation({
    mutationFn: save,
    onSuccess: () => {
      close();
      toast({ title: t("factory-setup.saved"), description: savedMessage });
    },
    onError: saveErrorToast(toast, { title: t("factory-setup.saveFailed") }),
  });
  const nameOf = (id: string) => chats.data?.find((chat) => chat.id === id)?.name || id;
  const shown = (chats.data ?? []).filter(
    (chat) => (!groupsOnly || isGroup(chat)) && searchAny(search, chat.name, chat.id)
  );

  return (
    <Card>
      <GroupCardHeader title={title} description={description} />
      <CardContent className="space-y-3">
        {picked === null ? (
          <div className="flex items-center gap-2 flex-wrap">
            {savedGroupId && (
              <span className="text-sm font-medium" data-testid={`text-${name}-wa-group`}>
                {nameOf(savedGroupId)}
              </span>
            )}
            <ChangeGroupButton setPicked={setPicked} savedGroupId={savedGroupId} name={name} />
          </div>
        ) : (
          <div className="space-y-2">
            <ChatSearchField search={search} setSearch={setSearch} name={name} />
            <ChatChoices
              chats={chats}
              shown={shown}
              picked={picked}
              setPicked={setPicked}
              name={name}
              groupsOnly={groupsOnly}
            />
            {picked && (
              <p className="text-xs text-muted-foreground">
                {tNode("factory-setup.selected2", { nameOf: <span className="font-medium">{nameOf(picked)}</span> })}
              </p>
            )}
            <div className="flex gap-2">
              <SaveGroupButton mutation={mutation} picked={picked} name={name} />
              <Button variant="outline" size="sm" onClick={close} data-testid={`button-cancel-${name}-wa-group`}>
                {t("factory-setup.cancel")}
              </Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function ChatChoices({
  chats,
  shown,
  picked,
  setPicked,
  name,
  groupsOnly,
}: {
  chats: UseQueryResult<WaChat[]>;
  shown: WaChat[];
  picked: string | null;
  setPicked: (id: string) => void;
  name: string;
  groupsOnly: boolean;
}) {
  const { t } = useModuleTranslation(factorySetupCatalog);
  return (
    <div className="border rounded-md max-h-48 overflow-y-auto text-sm">
      {chats.isLoading && (
        <p className="text-muted-foreground text-center py-4">
          <Loader2 className="h-4 w-4 inline me-1 animate-spin" />
          {t("factory-setup.loadingChats")}
        </p>
      )}
      {chats.error && (
        <ErrorText role="alert" className="text-destructive text-center py-4">
          {chats.error.message}
        </ErrorText>
      )}
      {chats.data && shown.length === 0 && (
        <p className="text-muted-foreground text-center py-4">{t("factory-setup.noChatsFound")}</p>
      )}
      {shown.map((chat) => (
        <button
          key={chat.id}
          type="button"
          aria-pressed={picked === chat.id}
          onClick={() => setPicked(chat.id)}
          className={`w-full text-start px-3 py-2 hover-elevate transition-colors ${
            picked === chat.id ? "bg-primary/10 text-primary font-medium" : ""
          }`}
          data-testid={`option-${name}-wa-chat-${chat.id}`}
        >
          <div className="font-medium">{chat.name || chat.id}</div>
          <div className="text-xs text-muted-foreground">{groupsOnly ? chat.id : chat.type}</div>
        </button>
      ))}
    </div>
  );
}

function GroupCardHeader({ title, description }: { title: string; description: string }) {
  return (
    <CardHeader>
      <CardTitle className="flex items-center gap-2">
        <MessageCircle className="h-5 w-5 text-muted-foreground" />
        {title}
      </CardTitle>
      <CardDescription>{description}</CardDescription>
    </CardHeader>
  );
}

function SaveGroupButton({
  mutation,
  picked,
  name,
}: {
  mutation: UseMutationResult<unknown, Error, string>;
  picked: string | null;
  name: string;
}) {
  const { t } = useModuleTranslation(factorySetupCatalog);
  return (
    <Button
      size="sm"
      onClick={() => picked && mutation.mutate(picked)}
      disabled={!picked || mutation.isPending}
      data-testid={`button-save-${name}-wa-group`}
    >
      {mutation.isPending ? (
        <Loader2 className="h-3 w-3 me-1 animate-spin" />
      ) : (
        <CheckCircle className="h-3 w-3 me-1" />
      )}
      {t("factory-setup.save")}
    </Button>
  );
}

function ChangeGroupButton({
  setPicked,
  savedGroupId,
  name,
}: {
  setPicked: (id: string) => void;
  savedGroupId: Props["savedGroupId"];
  name: string;
}) {
  const { t } = useModuleTranslation(factorySetupCatalog);
  return (
    <Button
      variant="outline"
      size="sm"
      onClick={() => setPicked(savedGroupId)}
      data-testid={`button-${savedGroupId ? "change" : "select"}-${name}-wa-group`}
    >
      {savedGroupId ? t("factory-setup.change") : t("factory-setup.selectWhatsappGroup")}
    </Button>
  );
}

function ChatSearchField({
  search,
  setSearch,
  name,
}: {
  search: string;
  setSearch: (value: string) => void;
  name: string;
}) {
  const { t } = useModuleTranslation(factorySetupCatalog);
  return (
    <Input
      placeholder={t("factory-setup.searchChats")}
      aria-label={t("factory-setup.searchChats")}
      value={search}
      onChange={(event) => setSearch(event.target.value)}
      data-testid={`input-${name}-wa-search`}
    />
  );
}
