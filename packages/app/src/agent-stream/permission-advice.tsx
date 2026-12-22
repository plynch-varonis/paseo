import React, { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Text, View } from "react-native";
import { StyleSheet, withUnistyles } from "react-native-unistyles";
import Sparkles from "lucide-react-native/icons/sparkles";
import type { AgentPermissionAdvice } from "@getpaseo/protocol/agent-types";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { mutedIconColorMapping } from "@/components/ui/icon-color";
import { StatusBadge } from "@/components/ui/status-badge";

const AdvisorIcon = withUnistyles(Sparkles, mutedIconColorMapping);
const ThemedLoadingSpinner = withUnistyles(LoadingSpinner, mutedIconColorMapping);

function adviceValueTranslationKey(value: string) {
  switch (value) {
    case "read":
      return "agentStream.permission.advice.values.read" as const;
    case "write":
      return "agentStream.permission.advice.values.write" as const;
    case "execute":
      return "agentStream.permission.advice.values.execute" as const;
    case "network":
      return "agentStream.permission.advice.values.network" as const;
    case "mixed":
      return "agentStream.permission.advice.values.mixed" as const;
    case "unknown":
      return "agentStream.permission.advice.values.unknown" as const;
    case "needed":
      return "agentStream.permission.advice.values.needed" as const;
    case "unclear":
      return "agentStream.permission.advice.values.unclear" as const;
    case "unnecessary":
      return "agentStream.permission.advice.values.unnecessary" as const;
    case "reversible":
      return "agentStream.permission.advice.values.reversible" as const;
    case "hard_to_reverse":
      return "agentStream.permission.advice.values.hardToReverse" as const;
    case "irreversible":
      return "agentStream.permission.advice.values.irreversible" as const;
    case "on_topic":
      return "agentStream.permission.advice.values.onTopic" as const;
    case "off_topic":
      return "agentStream.permission.advice.values.offTopic" as const;
    case "none":
      return "agentStream.permission.advice.values.none" as const;
    case "possible":
      return "agentStream.permission.advice.values.possible" as const;
    case "likely":
      return "agentStream.permission.advice.values.likely" as const;
    case "no":
      return "agentStream.permission.advice.values.no" as const;
    case "yes":
      return "agentStream.permission.advice.values.yes" as const;
    case "low":
      return "agentStream.permission.advice.values.low" as const;
    case "medium":
      return "agentStream.permission.advice.values.medium" as const;
    case "high":
      return "agentStream.permission.advice.values.high" as const;
    default:
      return null;
  }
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
    return [
      {
        label: t("agentStream.permission.advice.labels.touches"),
        value: advice.touches.length > 0 ? advice.touches.join(", ") : "—",
      },
      {
        label: t("agentStream.permission.advice.labels.effect"),
        value: formatValue(advice.effect),
      },
      {
        label: t("agentStream.permission.advice.labels.necessity"),
        value: formatValue(advice.necessity),
      },
      {
        label: t("agentStream.permission.advice.labels.reversibility"),
        value: formatValue(advice.reversibility),
      },
      {
        label: t("agentStream.permission.advice.labels.taskRelevance"),
        value: formatValue(advice.taskRelevance),
      },
      {
        label: t("agentStream.permission.advice.labels.productionImpact"),
        value: formatValue(advice.productionImpact),
      },
      {
        label: t("agentStream.permission.advice.labels.accessBypass"),
        value: formatValue(advice.accessBypass),
      },
      {
        label: t("agentStream.permission.advice.labels.risk"),
        value: formatValue(advice.risk),
      },
    ];
  }, [advice, t]);

  const recommendation = advice.status === "ready" ? advice.recommendation : null;
  const recommendationLabel =
    recommendation === "allow"
      ? t("agentStream.permission.advice.recommendations.allow")
      : recommendation === "review"
        ? t("agentStream.permission.advice.recommendations.review")
        : recommendation === "deny"
          ? t("agentStream.permission.advice.recommendations.deny")
          : null;
  const recommendationVariant =
    recommendation === "allow" ? "success" : recommendation === "review" ? "warning" : "error";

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
              <View key={fact.label} style={styles.fact}>
                <Text style={styles.factText}>
                  <Text style={styles.factLabel}>{fact.label}: </Text>
                  <Text style={styles.factValue}>{fact.value}</Text>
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
  rationale: {
    color: theme.colors.foregroundMuted,
    fontSize: theme.fontSize.sm,
    lineHeight: 18,
  },
  caveat: {
    color: theme.colors.foregroundExtraMuted,
    fontSize: theme.fontSize.sm,
    lineHeight: 18,
  },
}));
