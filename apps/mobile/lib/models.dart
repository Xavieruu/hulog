typedef UUID = String;
typedef Decimal = String;
typedef UtcMillis = String;

typedef Envelope = ({
  int version,
  UUID space,
  UUID event,
  UUID device,
  UUID actor,
  int epoch,
  int policyVersion,
  Decimal baseHead,
  String nonce,
  String ciphertext,
  String signature,
});

typedef SpaceView = ({
  UUID id,
  String label,
  String zone,
  int weekStart,
  bool memberWithdrawal,
  int epoch,
  Decimal appliedSeq,
});

typedef Jar = ({
  UUID id,
  UUID spaceId,
  String name,
  String icon,
  String currency,
  Decimal? targetMinor,
  String? deadlineLocal,
  String approvalMode,
  String state,
  UtcMillis openingAt,
  Map<String, int>? split,
  int revision,
});

typedef Entry = ({
  UUID id,
  UUID jarId,
  String type,
  Decimal amountMinor,
  UUID? contributorId,
  UUID recorderId,
  UtcMillis effectiveAt,
  UtcMillis recordedAt,
  String? note,
  String? reference,
  Map<String, int>? denominations,
  String status,
  int revision,
});

typedef Revision = ({
  UUID eventId,
  UUID entryId,
  int previousRevision,
  UUID actorId,
  String reason,
  Map<String, Object?> patch,
  UtcMillis recordedAt,
});

typedef Approval = ({
  UUID id,
  UUID entryId,
  int revision,
  UUID requesterId,
  UUID? decisionBy,
  String state,
  UtcMillis? decidedAt,
});

typedef Activity = ({
  UUID eventId,
  UUID spaceId,
  UUID actorId,
  UUID subjectId,
  String action,
  UtcMillis recordedAt,
  Decimal seq,
});

typedef Outbox = ({
  UUID eventId,
  UUID spaceId,
  Decimal basis,
  String sealedDraft,
  int attempts,
  UtcMillis nextAttempt,
  String state,
  String? rejection,
});

typedef Schedule = ({
  UUID id,
  UUID jarId,
  UUID userId,
  String localRule,
  String zone,
  UtcMillis nextInstant,
  UtcMillis? snoozeUntil,
  bool enabled,
});

typedef Preferences = ({
  UUID userId,
  List<String> pinnedOrder,
  UUID? defaultJar,
  String lastPeriod,
  List<String> presets,
  String theme,
  bool privacy,
  Map<String, Object?> muteRules,
  Map<String, Object?> notificationFlags,
});

typedef Dispute = ({
  UUID id,
  UUID entryId,
  UUID authorId,
  String reason,
  String? resolution,
  String state,
  UUID? resolver,
});
