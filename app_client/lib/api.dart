import 'dart:async';
import 'dart:convert';

import 'package:http/http.dart' as http;

import 'models.dart';

/// Adresse du serveur et enseigne, fournies à la compilation :
///   flutter run --dart-define=API_URL=https://api.exemple.ci --dart-define=ORG=ola-latrie
class AppConfig {
  /// « same-origin » : version web servie à la même adresse que le serveur.
  static const apiUrl = String.fromEnvironment('API_URL', defaultValue: 'http://localhost:3000');

  static String get resolvedApiUrl => apiUrl == 'same-origin' ? Uri.base.origin : apiUrl;
  static const org = String.fromEnvironment('ORG', defaultValue: 'ola-latrie');
  static const requestTimeout = Duration(seconds: 10);
}

class ApiException implements Exception {
  ApiException(this.status, this.code, this.message, [this.details = const {}]);
  final int status;
  final String code;
  final String message;
  final Map<String, dynamic> details;
  @override
  String toString() => 'ApiException($status, $code, $message)';
}

class NetworkException implements Exception {}

class Api {
  Api(this.baseUrl, {http.Client? client}) : _client = client ?? http.Client();

  final String baseUrl;
  final http.Client _client;
  String? accessToken;
  String? refreshToken;

  /// Appelé quand les jetons changent (pour les garder dans le téléphone).
  void Function(String access, String refresh)? onTokens;

  Future<dynamic> _send(String method, String path, {Object? body, Map<String, String>? query, bool auth = true, bool retry = true}) async {
    final request = http.Request(method, Uri.parse('$baseUrl$path').replace(queryParameters: query))
      ..headers['Content-Type'] = 'application/json'
      ..headers['X-Ola-Org'] = AppConfig.org;
    if (auth && accessToken != null) request.headers['Authorization'] = 'Bearer $accessToken';
    if (body != null) request.body = jsonEncode(body);

    http.Response res;
    try {
      res = await http.Response.fromStream(await _client.send(request).timeout(AppConfig.requestTimeout));
    } catch (_) {
      throw NetworkException();
    }

    // Session expirée : on la renouvelle une fois, puis on rejoue la requête.
    if (res.statusCode == 401 && auth && retry && refreshToken != null) {
      if (await _refresh()) return _send(method, path, body: body, query: query, retry: false);
    }

    final decoded = res.body.isEmpty ? null : jsonDecode(utf8.decode(res.bodyBytes));
    if (res.statusCode >= 400) {
      final j = decoded is Map ? decoded.cast<String, dynamic>() : <String, dynamic>{};
      throw ApiException(res.statusCode, j['code'] as String? ?? 'ERROR', j['message'] as String? ?? 'Erreur du serveur.',
          (j['details'] as Map?)?.cast<String, dynamic>() ?? const {});
    }
    return decoded;
  }

  Future<bool> _refresh() async {
    try {
      final j = await _send('POST', '/v1/customer/auth/refresh', body: {'refreshToken': refreshToken}, auth: false, retry: false) as Map;
      _setTokens(j.cast<String, dynamic>());
      return true;
    } on ApiException {
      return false;
    }
  }

  void _setTokens(Map<String, dynamic> j) {
    accessToken = j['accessToken'] as String;
    refreshToken = j['refreshToken'] as String;
    onTokens?.call(accessToken!, refreshToken!);
  }

  Future<void> requestOtp(String phone) => _send('POST', '/v1/customer/auth/otp/request', body: {'phone': phone}, auth: false);

  /// Code correct : le profil si le numéro est inscrit, sinon un jeton d'inscription.
  Future<({Profile? profile, String? registrationToken})> verifyOtp(String phone, String code) async {
    final j = (await _send('POST', '/v1/customer/auth/otp/verify', body: {'phone': phone, 'code': code}, auth: false) as Map).cast<String, dynamic>();
    if (j['registrationToken'] != null) return (profile: null, registrationToken: j['registrationToken'] as String);
    _setTokens(j);
    return (profile: Profile.fromJson((j['customer'] as Map).cast<String, dynamic>()), registrationToken: null);
  }

  Future<Profile> register({
    required String registrationToken,
    required String firstName,
    String? lastName,
    required String vehicleType,
    required String pin,
    required bool marketingConsent,
  }) async {
    final j = (await _send('POST', '/v1/customer/auth/register', auth: false, body: {
      'registrationToken': registrationToken,
      'firstName': firstName,
      if (lastName != null && lastName.isNotEmpty) 'lastName': lastName,
      'vehicleType': vehicleType,
      'pin': pin,
      'termsAccepted': true,
      'marketingConsent': marketingConsent,
    }) as Map)
        .cast<String, dynamic>();
    _setTokens(j);
    return Profile.fromJson((j['customer'] as Map).cast<String, dynamic>());
  }

  Future<Profile> me() async => Profile.fromJson((await _send('GET', '/v1/customer/me') as Map).cast<String, dynamic>());

  Future<List<Passage>> transactions() async {
    final j = (await _send('GET', '/v1/customer/me/transactions', query: {'limit': '50'}) as Map);
    return [for (final t in j['items'] as List) Passage.fromJson((t as Map).cast<String, dynamic>())];
  }

  Future<List<Reward>> rewards() async => [for (final r in await _send('GET', '/v1/customer/rewards') as List) Reward.fromJson((r as Map).cast<String, dynamic>())];

  Future<List<Announcement>> announcements() async =>
      [for (final a in await _send('GET', '/v1/customer/announcements') as List) Announcement.fromJson((a as Map).cast<String, dynamic>())];

  Future<void> review({required String transactionId, required int rating, required List<String> tags, String? comment}) =>
      _send('POST', '/v1/customer/reviews', body: {
        'transactionId': transactionId,
        'rating': rating,
        'tags': tags,
        if (comment != null && comment.trim().isNotEmpty) 'comment': comment.trim(),
      });
}
