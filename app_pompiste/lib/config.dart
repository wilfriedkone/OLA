/// Configuration fournie à la compilation :
///   flutter run --dart-define=API_URL=https://api.exemple.ci --dart-define=DEVICE_ID=...
class AppConfig {
  /// Adresse du serveur OLA STATION.
  /// « same-origin » : version web servie à la même adresse que le serveur.
  static const apiUrl = String.fromEnvironment('API_URL', defaultValue: 'http://localhost:3000');

  static String get resolvedApiUrl => apiUrl == 'same-origin' ? Uri.base.origin : apiUrl;

  /// Identifiant du téléphone de la station, pré-rempli à l'installation (sinon saisi par le gérant).
  static const deviceId = String.fromEnvironment('DEVICE_ID', defaultValue: '');

  /// Délai entre deux tentatives d'envoi des passages en attente.
  static const syncEvery = Duration(seconds: 20);

  /// Délai maximum d'une requête : au-delà, on considère le réseau coupé.
  static const requestTimeout = Duration(seconds: 8);
}
