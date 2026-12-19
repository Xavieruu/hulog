typedef Json = Map<String, dynamic>;

// Persist the contiguous ciphertext log and its pending write together.
Future<void> flush(
  Json disk,
  Json? next, {
  required Future<void> Function(Json) save,
  required Future<Json?> Function(Json) send,
  required Future<Json> Function(int) pull,
  required Future<bool> Function(Json) verify,
}) async {
  final rows = <Json>[], seen = <String>{};
  Future<void> append(Json row) async {
    final box = row['box'];
    if (row['seq'] != '${rows.length + 1}' ||
        box['baseHead'] != '${rows.length}' ||
        !seen.add(box['event']) ||
        !await verify(row)) {
      throw StateError('Invalid history');
    }
    rows.add(row);
  }

  for (final row in disk['rows']) {
    await append(row);
  }
  final Json? pending = disk['pending'] ?? next;
  if (pending != null &&
      (pending['baseHead'] != '${rows.length}' ||
          seen.contains(pending['event']) ||
          (disk['pending'] != null && next != null))) {
    throw StateError('Stale draft');
  }
  if (next != null) {
    await save({
      'rows': [...rows],
      'pending': pending,
    });
  }
  final receipt = pending == null ? null : await send(pending);
  var head = rows.length;
  do {
    final page = await pull(rows.length);
    final end = int.parse(page['head']);
    final items = page['items'] as List;
    if (end < head ||
        end < rows.length + items.length ||
        (items.isEmpty && end > rows.length)) {
      throw StateError('Invalid cursor');
    }
    head = end;
    for (final row in items) {
      await append(row);
    }
  } while (rows.length < head);
  if (pending != null) {
    final index = int.parse(pending['baseHead']);
    final row = rows.length > index ? rows[index] : null;
    if (receipt == null) {
      if (row != null && !seen.contains(pending['event'])) {
        await save({'rows': rows, 'pending': null});
      }
      throw StateError('Review changes before retrying');
    }
    if (row == null ||
        row['seq'] != receipt['seq'] ||
        receipt['event'] != pending['event'] ||
        [
          'event',
          'signature',
          'ciphertext',
        ].any((field) => row['box'][field] != pending[field])) {
      throw StateError('Receipt mismatch');
    }
  }
  await save({'rows': rows, 'pending': null});
}
