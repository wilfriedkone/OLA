import 'dart:async';
import 'dart:convert';

import 'package:http/http.dart' as http;

import 'config.dart';
import 'models.dart';

/// Erreur métier renvoyée par le serveur : { code, message, details }.
class ApiException implements Exception {
  ApiException(this.status, this.code, this.message, [this.details = const {}]);
  final int status;
  final String code;
  final String message;
  final Map<String, dynamic> details;

  @override
  String toString() => 'ApiException($status, $code, $message)';
}

/// Serveur injoignable (pas de réseau, délai dépassé).
class NetworkException implements Exception {
  @override
  String toString() => 'NetworkException';
}

class Api {
  Api(this.baseUrl, {http.Client? client}) : _client = client ?? http.Client();

  final String baseUrl;
  final http.Client _client;
  String? token;

  Future<Map<String, dynamic>> _send(String method, String path, {Object? body, Map<String, String>? query}) async {
    final uri = Uri.parse('$baseUrl$path').replace(queryParameters: query);
    final request = http.Request(method, uri)
      ..headers['Content-Type'] = 'application/json'
      ..headers['Accept'] = 'application/json';
    if (token != null) request.headers['Authorization'] = 'Bearer $token';
    if (body != null) request.body = jsonEncode(body);

    http.Response res;
    try {
      res = await http.Response.fromStream(await _client.send(request).timeout(AppConfig.requestTimeout));
    } catch (_) {
      throw NetworkException();
    }

    final decoded = res.body.isEmpty ? <String, dynamic>{} : jsonDecode(utf8.decode(res.bodyBytes));
    final json = decoded is Map<String, dynamic> ? decoded : <String, dynamic>{'data': decoded};
    if (res.statusCode >= 400) {
      throw ApiException(
        res.statusCode,
        json['code'] as String? ?? 'ERROR',
        json['message'] as String? ?? 'Erreur du serveur (${res.statusCode}).',
        (json['details'] as Map?)?.cast<String, dynamic>() ?? const {},
      );
    }
    return json;
  }

  Future<StaffSession> login({required String deviceId, required String staffCode, required String pin}) async {
    final j = await _send('POST', '/v1/staff/auth/login', body: {'deviceId': deviceId, 'staffCode': staffCode, 'pin': pin});
    return StaffSession(
      token: j['accessToken'] as String,
      staffId: (j['staff'] as Map)['id'] as String,
      firstName: (j['staff'] as Map)['firstName'] as String,
      stationId: (j['station'] as Map)['id'] as String,
      stationName: (j['station'] as Map)['name'] as String,
    );
  }

  Future<Bootstrap> bootstrap() async => Bootstrap.fromJson(await _send('GET', '/v1/staff/bootstrap'));

  Future<CustomerSummary> lookup({String? phone, String? qr}) async {
    final j = await _send('GET', '/v1/staff/customers/lookup', query: {'phone': ?phone, 'qr': ?qr});
    return CustomerSummary.fromJson(j);
  }

  Future<void> signupOtp(String phone) => _send('POST', '/v1/staff/customers/otp', body: {'phone': phone});

  Future<CustomerSummary> signup({
    required String phone,
    required String firstName,
    required String vehicleType,
    required String pin,
    String? otpCode,
  }) async {
    final j = await _send('POST', '/v1/staff/customers', body: {
      'phone': phone,
      'firstName': firstName,
      'vehicleType': vehicleType,
      'pin': pin,
      'otpCode': ?otpCode,
      'termsAccepted': true,
    });
    return CustomerSummary.fromJson(j);
  }

  Future<TxResult> createTransaction(Map<String, dynamic> tx) async =>
      TxResult.fromJson(await _send('POST', '/v1/staff/transactions', body: tx));

  /// Remise d'un cadeau, confirmée par le PIN du client.
  Future<RedemptionResult> redeem({required String customerId, required String rewardId, required String customerPin}) async =>
      RedemptionResult.fromJson(await _send('POST', '/v1/staff/redemptions', body: {'customerId': customerId, 'rewardId': rewardId, 'customerPin': customerPin}));

  /// Envoi des passages hors ligne : un résultat par passage { id, status, result?, error? }.
  Future<List<Map<String, dynamic>>> sync(List<Map<String, dynamic>> items) async {
    final j = await _send('POST', '/v1/staff/transactions/sync', body: {'items': items});
    return [for (final r in j['results'] as List) (r as Map).cast<String, dynamic>()];
  }

  Future<bool> ping() async {
    try {
      await _send('GET', '/health');
      return true;
    } on NetworkException {
      return false;
    }
  }
}
