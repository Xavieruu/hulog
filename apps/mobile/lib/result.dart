class Result<T> {
  final T? value;
  final String? error;
  const Result.success(T this.value) : error = null;
  const Result.failure(String this.error) : value = null;
  bool get ok => error == null;
}
