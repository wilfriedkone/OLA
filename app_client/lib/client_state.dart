import 'package:material_ui/material_ui.dart';

import 'api.dart';
import 'models.dart';
import 'storage.dart';

/// État de l'app client : session, profil et données affichées.
class ClientState extends ChangeNotifier {
  ClientState({required this.api, required this.store}) {
    api.onTokens = (access, refresh) {
      store.write(_kAccess, access);
      store.write(_kRefresh, refresh);
    };
  }

  final Api api;
  final KeyValueStore store;

  static const _kAccess = 'access_token';
  static const _kRefresh = 'refresh_token';

  bool loaded = false;
  Profile? profile;
  List<Passage> passages = [];
  List<Reward> rewards = [];
  List<Announcement> announcements = [];
  bool offline = false;

  bool get loggedIn => profile != null;

  /// Au lancement : si une session est gardée dans le téléphone, on recharge le profil.
  Future<void> load() async {
    api.accessToken = await store.read(_kAccess);
    api.refreshToken = await store.read(_kRefresh);
    if (api.refreshToken != null) {
      try {
        await refresh();
      } on ApiException {
        await logout();
      } on NetworkException {
        offline = true;
      }
    }
    loaded = true;
    notifyListeners();
  }

  /// Recharge tout ce que l'app affiche.
  Future<void> refresh() async {
    final results = await Future.wait([api.me(), api.transactions(), api.rewards(), api.announcements()]);
    profile = results[0] as Profile;
    passages = results[1] as List<Passage>;
    rewards = results[2] as List<Reward>;
    announcements = results[3] as List<Announcement>;
    offline = false;
    notifyListeners();
  }

  /// Après le code SMS : renvoie le jeton d'inscription si le numéro n'est pas encore inscrit.
  Future<String?> verifyOtp(String phone, String code) async {
    final r = await api.verifyOtp(phone, code);
    if (r.registrationToken != null) return r.registrationToken;
    profile = r.profile;
    await refresh();
    return null;
  }

  Future<void> register({
    required String registrationToken,
    required String firstName,
    String? lastName,
    required String vehicleType,
    required String pin,
    required bool marketingConsent,
  }) async {
    profile = await api.register(
      registrationToken: registrationToken,
      firstName: firstName,
      lastName: lastName,
      vehicleType: vehicleType,
      pin: pin,
      marketingConsent: marketingConsent,
    );
    await refresh();
  }

  Future<void> sendReview({required String transactionId, required int rating, required List<String> tags, String? comment}) async {
    await api.review(transactionId: transactionId, rating: rating, tags: tags, comment: comment);
    passages = await api.transactions();
    notifyListeners();
  }

  /// Prochain cadeau à viser : le premier qui n'est pas encore disponible.
  Reward? get nextReward {
    for (final r in rewards) {
      if (!r.available && r.tierRequired == null) return r;
    }
    return null;
  }

  List<Reward> get availableRewards => [for (final r in rewards) if (r.available) r];

  Future<void> logout() async {
    await store.delete(_kAccess);
    await store.delete(_kRefresh);
    api.accessToken = null;
    api.refreshToken = null;
    profile = null;
    passages = [];
    rewards = [];
    announcements = [];
    notifyListeners();
  }
}
