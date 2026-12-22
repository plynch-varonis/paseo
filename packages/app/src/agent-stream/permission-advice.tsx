import React, { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import Sparkles from "lucide-react-native/icons/sparkles";
import type {
  AgentPermissionAdvice,
  AgentPermissionAdviceRecommendation,
} from "@getpaseo/protocol/agent-types";
import { adviceFactTone } from "@/agent-stream/permission-advice-facts";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { mutedIconColorMapping } from "@/components/ui/icon-color";
import { StatusBadge, type StatusBadgeVariant } from "@/components/ui/status-badge";

const AdvisorIcon = withUnistyles(Sparkles, mutedIconColorMapping);
const ThemedLoadingSpinner = withUnistyles(LoadingSpinner, mutedIconColorMapping);

const ADVICE_VALUE_TRANSLATION_KEYS: Record<string, string> = {
  read: "agentStream.permission.advice.values.read",
  write: "agentStream.permission.advice.values.write",
  execute: "agentStream.permission.advice.values.execute",
  network: "agentStream.permission.advice.values.network",
  mixed: "agentStream.permission.advice.values.mixed",
  unknown: "agentStream.permission.advice.values.unknown",
  needed: "agentStream.permission.advice.values.needed",
  unclear: "agentStream.permission.advice.values.unclear",
  unnecessary: "agentStream.permission.advice.values.unnecessary",
  reversible: "agentStream.permission.advice.values.reversible",
  hard_to_reverse: "agentStream.permission.advice.values.hardToReverse",
  irreversible: "agentStream.permission.advice.values.irreversible",
  on_topic: "agentStream.permission.advice.values.onTopic",
  off_topic: "agentStream.permission.advice.values.offTopic",
  none: "agentStream.permission.advice.values.none",
  possible: "agentStream.permission.advice.values.possible",
  likely: "agentStream.permission.advice.values.likely",
  no: "agentStream.permission.advice.values.no",
  yes: "agentStream.permission.advice.values.yes",
  low: "agentStream.permission.advice.values.low",
  medium: "agentStream.permission.advice.values.medium",
  high: "agentStream.permission.advice.values.high",
};

const RECOMMENDATION_TRANSLATION_KEYS: Record<AgentPermissionAdviceRecommendation, string> = {
  allow: "agentStream.permission.advice.recommendations.allow",
  review: "agentStream.permission.advice.recommendations.review",
  deny: "agentStream.permission.advice.recommendations.deny",
};

const RECOMMENDATION_VARIANTS: Record<AgentPermissionAdviceRecommendation, StatusBadgeVariant> = {
  allow: "success",
  review: "warning",
  deny: "error",
};

function adviceValueTranslationKey(value: string): string | null {
  return ADVICE_VALUE_TRANSLATION_KEYS[value] ?? null;
}

export function PermissionAdviceView({ advice }: { advice: AgentPermissionAdvice }) {
  const { t } = useTranslation();

  const facts = useMemo(() => {
    if (advice.status !== "ready") {
      return [];
    }
    const formatValue = (value: string) => {
      const translationKey = adviceValueTranslationKey(value);
      return translationKey ? t(translationKey) : value.replaceAll("_", " ");
    };
    const fact = (
      dimension: string,
      labelKey: string,
      value: string,
      options?: { fullWidth?: boolean },
    ) => ({
      label: t(labelKey),
      value: formatValue(value),
      tone: adviceFactTone(dimension, value),
      fullWidth: options?.fullWidth === true,
    });
    return [
      fact("risk", "agentStream.permission.advice.labels.risk", advice.risk),
      fact("effect", "agentStream.permission.advice.labels.effect", advice.effect),
      fact("necessity", "agentStream.permission.advice.labels.necessity", advice.necessity),
      fact(
        "reversibility",
        "agentStream.permission.advice.labels.reversibility",
        advice.reversibility,
      ),
      fact(
        "productionImpact",
        "agentStream.permission.advice.labels.productionImpact",
        advice.productionImpact,
      ),
      fact(
        "accessBypass",
        "agentStream.permission.advice.labels.accessBypass",
        advice.accessBypass,
      ),
      fact(
        "taskRelevance",
        "agentStream.permission.advice.labels.taskRelevance",
        advice.taskRelevance,
      ),
      {
        label: t("agentStream.permission.advice.labels.touches"),
        value: advice.touches.length > 0 ? advice.touches.join(", ") : "—",
        tone: null,
        fullWidth: true,
      },
    ];
  }, [advice, t]);

  const recommendation = advice.status === "ready" ? advice.recommendation : null;
  const recommendationLabel = recommendation
    ? t(RECOMMENDATION_TRANSLATION_KEYS[recommendation])
    : null;
  const recommendationVariant = recommendation ? RECOMMENDATION_VARIANTS[recommendation] : "muted";

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View style={styles.headingGroup}>
          <AdvisorIcon size={14} />
          <Text style={styles.heading}>{t("agentStream.permission.advice.title")}</Text>
        </View>
        {recommendationLabel ? (
          <StatusBadge label={recommendationLabel} variant={recommendationVariant} size="xs" />
        ) : null}
      </View>

      {advice.status === "pending" ? (
        <View style={styles.pendingRow}>
          <ThemedLoadingSpinner
            size="small"
            accessibilityLabel={t("agentStream.permission.advice.pending")}
          />
          <Text style={styles.pendingText}>{t("agentStream.permission.advice.pending")}</Text>
        </View>
      ) : (
        <>
          <Text style={styles.summary}>{advice.summary}</Text>
          <View style={styles.factsGrid}>
            {facts.map((fact) => (
              <View key={fact.label} style={[styles.fact, fact.fullWidth && styles.factFullWidth]}>
                <Text style={styles.factText}>
                  <Text style={styles.factLabel}>{fact.label}: </Text>
                  <Text
                    style={[
                      styles.factValue,
                      fact.tone === "warning" && styles.factValueWarning,
                      fact.tone === "danger" && styles.factValueDanger,
                    ]}
                  >
                    {fact.value}
                  </Text>
                </Text>
              </View>
            ))}
          </View>
          <Text style={styles.rationale}>{advice.rationale}</Text>
          <Text style={styles.caveat}>{t("agentStream.permission.advice.caveat")}</Text>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create((theme) => ({
  container: {
    gap: theme.spacing[2],
    padding: theme.spacing[2],
    borderRadius: theme.borderRadius.md,
    borderWidth: theme.borderWidth[1],
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface2,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: theme.spacing[2],
  },
  headingGroup: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[1.5],
    flexShrink: 1,
  },
  heading: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.sm,
    fontWeight: theme.fontWeight.medium,
  },
  pendingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: theme.spacing[2],
  },
  pendingText: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
  },
  summary: {
    color: theme.colors.foreground,
    fontSize: theme.fontSize.base,
    lineHeight: 20,
  },
  factsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    rowGap: theme.spacing[1],
    columnGap: theme.spacing[2],
  },
  fact: {
    flexBasis: "47%",
    flexGrow: 1,
    minWidth: 132,
  },
  factFullWidth: {
    flexBasis: "100%",
  },
  factText: {
    fontSize: theme.fontSize.sm,
    lineHeight: 18,
  },
  factLabel: {
    color: theme.colors.foregroundMuted,
  },
  factValue: {
    color: theme.colors.foreground,
  },
  factValueWarning: {
    color: theme.colors.statusWarning,
  },
  factValueDanger: {
    color: theme.colors.statusDanger,
  },
  rationale: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    lineHeight: 18,
  },
  caveat: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    lineHeight: 18,
  },
}));
