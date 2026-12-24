<?php

use App\Http\Controllers\Api\ActivityLogController;
use App\Http\Controllers\Api\AdminUserController;
use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\BarterShipmentController;
use App\Http\Controllers\Api\BrowserAlertController;
use App\Http\Controllers\Api\CalendarController;
use App\Http\Controllers\Api\CampaignController;
use App\Http\Controllers\Api\CompanyController;
use App\Http\Controllers\Api\CompanyLandingController;
use App\Http\Controllers\Api\ConversationController;
use App\Http\Controllers\Api\CouponEarningController;
use App\Http\Controllers\Api\CreatorController;
use App\Http\Controllers\Api\CreatorCouponController;
use App\Http\Controllers\Api\CreatorGroupController;
use App\Http\Controllers\Api\CreatorProgramController;
use App\Http\Controllers\Api\CreatorStorefrontController;
use App\Http\Controllers\Api\CreatorVideoController;
use App\Http\Controllers\Api\DashboardController;
use App\Http\Controllers\Api\DeviceTokenController;
use App\Http\Controllers\Api\FinancePaymentController;
use App\Http\Controllers\Api\HealthController;
use App\Http\Controllers\Api\MailMessageController;
use App\Http\Controllers\Api\MailTemplateController;
use App\Http\Controllers\Api\MailUnsubscribeController;
use App\Http\Controllers\Api\MediaController;
use App\Http\Controllers\Api\NavController;
use App\Http\Controllers\Api\NotificationController;
use App\Http\Controllers\Api\NotificationPreferenceController;
use App\Http\Controllers\Api\PostalCodeController;
use App\Http\Controllers\Api\RecurringContractController;
use App\Http\Controllers\Api\ResendWebhookController;
use App\Http\Controllers\Api\ShippingLabelController;
use App\Http\Controllers\Api\TrainingController;
use App\Http\Controllers\Api\UserController;
use App\Http\Middleware\ThrottleApiTraffic;
use Illuminate\Support\Facades\Route;

Route::get('/health', HealthController::class);
Route::post('webhooks/resend', ResendWebhookController::class);
Route::get('mail/unsubscribe/{user}', MailUnsubscribeController::class)->name('mail.unsubscribe')->middleware('signed');

Route::get('landings/{slug}/program', [CompanyLandingController::class, 'program'])->middleware('throttle:public-read');
Route::get('programs/{slug}', [CreatorProgramController::class, 'showPublic'])->middleware('throttle:public-read');
Route::get('programs/{slug}/landing', [CreatorProgramController::class, 'showLanding'])->middleware('throttle:public-read');
Route::get('landings/{slug}', [CompanyLandingController::class, 'showPublic'])->middleware('throttle:public-read');
Route::post('landings/{slug}/events', [CompanyLandingController::class, 'track'])->middleware('throttle:60,1');
Route::get('storefronts/{storefront}', [CreatorStorefrontController::class, 'showPublic'])->where('storefront', '[A-Za-z0-9\-]+')->middleware('throttle:public-read');
Route::post('storefronts/{storefront}/items/{item}/like', [CreatorStorefrontController::class, 'like'])->where('storefront', '[A-Za-z0-9\-]+')->middleware('throttle:30,1');
Route::post('storefronts/{storefront}/items/{item}/share', [CreatorStorefrontController::class, 'share'])->where('storefront', '[A-Za-z0-9\-]+')->middleware('throttle:30,1');
Route::post('storefronts/{storefront}/events', [CreatorStorefrontController::class, 'track'])->where('storefront', '[A-Za-z0-9\-]+')->middleware('throttle:60,1');

Route::prefix('auth')->group(function () {
    Route::post('register/creator', [AuthController::class, 'registerCreator'])->middleware('throttle:auth-public');
    Route::post('register/company', [AuthController::class, 'registerCompany'])->middleware('throttle:auth-public');
    Route::post('login', [AuthController::class, 'login'])->middleware('throttle:login');
    Route::post('two-factor/verify', [AuthController::class, 'verifyTwoFactor'])->middleware('throttle:two-factor');
    Route::post('two-factor/resend', [AuthController::class, 'resendTwoFactor'])->middleware('throttle:two-factor');
    Route::post('forgot-password', [AuthController::class, 'forgotPassword'])->middleware('throttle:auth-public');
    Route::post('reset-password', [AuthController::class, 'resetPassword'])->middleware('throttle:auth-public');
    Route::get('google/redirect', [AuthController::class, 'googleRedirect'])->middleware('throttle:oauth');
    Route::get('google/callback', [AuthController::class, 'googleCallback'])->middleware('throttle:oauth');

    Route::middleware(['auth:sanctum', ThrottleApiTraffic::class])->group(function () {
        Route::post('logout', [AuthController::class, 'logout']);
        Route::get('me', [AuthController::class, 'me']);
        Route::patch('me', [AuthController::class, 'updateMe']);
        Route::patch('me/chat-identity', [AuthController::class, 'updateChatIdentity']);
        Route::post('lgpd', [AuthController::class, 'acceptLgpd']);
        Route::patch('company', [AuthController::class, 'switchCompany']);
        Route::patch('locale', [AuthController::class, 'updateLocale']);
        Route::post('google/complete', [AuthController::class, 'completeGoogleProfile']);
        Route::post('two-factor/enable', [AuthController::class, 'enableTwoFactor'])->middleware('throttle:two-factor');
        Route::post('two-factor/confirm', [AuthController::class, 'confirmTwoFactor'])->middleware('throttle:two-factor');
        Route::post('two-factor/disable-challenge', [AuthController::class, 'disableTwoFactorChallenge'])->middleware('throttle:two-factor');
        Route::post('two-factor/disable', [AuthController::class, 'disableTwoFactor'])->middleware('throttle:two-factor');
    });
});

Route::middleware(['auth:sanctum', 'actor', 'activity', ThrottleApiTraffic::class])->group(function () {
    Route::post('media', [MediaController::class, 'store']);
    Route::post('media/uploads', [MediaController::class, 'initUpload']);
    Route::post('media/uploads/{uploadId}/chunks/{index}', [MediaController::class, 'storeChunk'])->whereNumber('index');
    Route::get('media/uploads/{uploadId}', [MediaController::class, 'uploadStatus']);
    Route::post('media/uploads/{uploadId}', [MediaController::class, 'completeUpload']);
    Route::delete('media/uploads/{uploadId}', [MediaController::class, 'cancelUpload']);
    Route::get('dashboard', DashboardController::class);
    Route::get('calendar', CalendarController::class);
    Route::get('nav', NavController::class);
    Route::get('postal-codes', PostalCodeController::class)->middleware('throttle:60,1');
    Route::post('device-tokens', [DeviceTokenController::class, 'store']);
    Route::delete('device-tokens', [DeviceTokenController::class, 'destroy']);
    Route::post('landings/{slug}/claim', [CompanyLandingController::class, 'claim']);
    Route::post('programs/{slug}/apply', [CreatorProgramController::class, 'applyLanding']);

    Route::get('creator-programs/templates', [CreatorProgramController::class, 'templates']);
    Route::get('creator-program-invites', [CreatorProgramController::class, 'myInvites']);
    Route::post('creator-program-invites/{invite}/accept', [CreatorProgramController::class, 'acceptInvite']);
    Route::post('creator-program-invites/{invite}/decline', [CreatorProgramController::class, 'declineInvite']);
    Route::get('creator-programs', [CreatorProgramController::class, 'index']);
    Route::get('creator-programs/{creatorProgram}', [CreatorProgramController::class, 'show']);
    Route::post('creator-programs/{creatorProgram}/contents', [CreatorProgramController::class, 'storeContent']);
    Route::delete('creator-programs/{creatorProgram}/contents/{content}', [CreatorProgramController::class, 'destroyContent']);

    Route::get('creators', [CreatorController::class, 'index']);
    Route::post('creators/follower-sync', [CreatorController::class, 'refreshFollowers'])->middleware('throttle:30,1');
    Route::get('creators/follower-sync', [CreatorController::class, 'refreshFollowersStatus'])->middleware('throttle:120,1');
    Route::get('creators/{creator}', [CreatorController::class, 'show']);
    Route::patch('creators/{creator}', [CreatorController::class, 'update']);
    Route::post('creators/{creator}/portfolio', [CreatorController::class, 'storePortfolio']);
    Route::delete('creators/{creator}/portfolio/{video}', [CreatorController::class, 'destroyPortfolio']);
    Route::post('creators/{creator}/contract', [CreatorController::class, 'acceptContract']);
    Route::post('creators/{creator}/social-sync', [CreatorController::class, 'syncSocials'])->middleware('throttle:20,1');
    Route::get('creators/{creator}/social-sync', [CreatorController::class, 'socialSyncStatus'])->middleware('throttle:60,1');
    Route::get('creators/{creator}/storefront', [CreatorStorefrontController::class, 'show']);
    Route::patch('creators/{creator}/storefront', [CreatorStorefrontController::class, 'update']);
    Route::post('creators/{creator}/storefront/categories', [CreatorStorefrontController::class, 'storeCategory']);
    Route::patch('creators/{creator}/storefront/categories/{category}', [CreatorStorefrontController::class, 'updateCategory']);
    Route::delete('creators/{creator}/storefront/categories/{category}', [CreatorStorefrontController::class, 'destroyCategory']);
    Route::post('creators/{creator}/storefront/items', [CreatorStorefrontController::class, 'storeItem']);
    Route::patch('creators/{creator}/storefront/items/{item}', [CreatorStorefrontController::class, 'updateItem']);
    Route::delete('creators/{creator}/storefront/items/{item}', [CreatorStorefrontController::class, 'destroyItem']);

    Route::get('companies', [CompanyController::class, 'index']);
    Route::get('companies/{company}', [CompanyController::class, 'show']);
    Route::patch('companies/{company}', [CompanyController::class, 'update']);
    Route::delete('companies/{company}', [CompanyController::class, 'destroy'])->middleware(['role:admin', 'permission:companies.moderate']);
    Route::post('companies/{company}/favorites/{creator}', [CompanyController::class, 'toggleFavorite']);

    Route::get('campaigns', [CampaignController::class, 'index']);
    Route::get('campaigns/available', [CampaignController::class, 'available']);
    Route::get('campaigns/{campaign}', [CampaignController::class, 'show']);
    Route::post('campaigns/{campaign}/post-metrics-sync', [CampaignController::class, 'syncPostMetrics'])->middleware('throttle:metrics-sync');
    Route::get('campaigns/{campaign}/post-metrics-sync', [CampaignController::class, 'postMetricsStatus'])->middleware('throttle:metrics-sync-status');
    Route::post('campaigns/{campaign}/apply', [CampaignController::class, 'apply']);
    Route::post('campaigns/{campaign}/invitation', [CampaignController::class, 'respondInvitation']);
    Route::patch('campaign-creators/{campaignCreator}', [CampaignController::class, 'updateParticipation']);
    Route::get('barter-shipments', [BarterShipmentController::class, 'index']);
    Route::get('creator-videos', [CreatorVideoController::class, 'index']);
    Route::put('creator-videos/{creatorVideo}/tags', [CreatorVideoController::class, 'updateTags']);
    Route::post('creator-videos/{creatorVideo}/usages', [CreatorVideoController::class, 'storeUsage']);
    Route::delete('creator-videos/{creatorVideo}/usages/{creatorVideoUsage}', [CreatorVideoController::class, 'destroyUsage']);

    Route::get('recurring-contracts', [RecurringContractController::class, 'index']);
    Route::get('recurring-contracts/{recurringContract}', [RecurringContractController::class, 'show']);
    Route::post('recurring-contracts/{recurringContract}/post-metrics-sync', [RecurringContractController::class, 'syncPostMetrics'])->middleware('throttle:metrics-sync');
    Route::get('recurring-contracts/{recurringContract}/post-metrics-sync', [RecurringContractController::class, 'postMetricsStatus'])->middleware('throttle:metrics-sync-status');
    Route::patch('content-planning-items/{contentPlanningItem}', [RecurringContractController::class, 'updateItem']);

    Route::get('coupons', [CreatorCouponController::class, 'index']);
    Route::get('coupons/export', [CreatorCouponController::class, 'export']);
    Route::post('coupons/{creatorCoupon}/change-request', [CreatorCouponController::class, 'requestChange']);
    Route::delete('coupons/{creatorCoupon}/change-request', [CreatorCouponController::class, 'cancelChange']);

    Route::get('finance-payments', [FinancePaymentController::class, 'index']);
    Route::patch('finance-payments/settings', [FinancePaymentController::class, 'updateSettings']);
    Route::patch('finance-payments/{financePayment}', [FinancePaymentController::class, 'update']);
    Route::post('finance-payments/{financePayment}/invoice', [FinancePaymentController::class, 'submitInvoice']);
    Route::post('finance-payments/{financePayment}/approve', [FinancePaymentController::class, 'approve']);
    Route::post('finance-payments/{financePayment}/reject', [FinancePaymentController::class, 'reject']);
    Route::post('finance-payments/{financePayment}/pay', [FinancePaymentController::class, 'pay']);

    Route::get('browser-alerts', [BrowserAlertController::class, 'index']);
    Route::post('browser-alerts/seen', [BrowserAlertController::class, 'seen']);
    Route::get('conversations/recipients', [ConversationController::class, 'recipients']);
    Route::get('conversations', [ConversationController::class, 'index']);
    Route::post('conversations', [ConversationController::class, 'store'])->middleware('throttle:30,1');
    Route::get('conversations/{conversation}', [ConversationController::class, 'show']);
    Route::post('conversations/{conversation}/messages', [ConversationController::class, 'reply'])->middleware('throttle:30,1');
    Route::post('conversations/{conversation}/close', [ConversationController::class, 'close'])->middleware('throttle:30,1');

    Route::get('trainings', [TrainingController::class, 'index']);
    Route::post('trainings', [TrainingController::class, 'store']);
    Route::get('trainings/{training}/progress', [TrainingController::class, 'roster']);
    Route::put('trainings/{training}/questions', [TrainingController::class, 'syncQuestions']);
    Route::post('trainings/{training}/assignments', [TrainingController::class, 'storeAssignments']);
    Route::delete('trainings/{training}/assignments/{creator}', [TrainingController::class, 'destroyAssignment']);
    Route::post('trainings/{training}/modules', [TrainingController::class, 'storeModule']);
    Route::post('trainings/{training}/quiz', [TrainingController::class, 'submitQuiz']);
    Route::get('trainings/{training}', [TrainingController::class, 'show']);
    Route::patch('trainings/{training}', [TrainingController::class, 'update']);
    Route::delete('trainings/{training}', [TrainingController::class, 'destroy']);
    Route::patch('training-modules/{trainingModule}', [TrainingController::class, 'updateModule']);
    Route::delete('training-modules/{trainingModule}', [TrainingController::class, 'destroyModule']);
    Route::post('training-modules/{trainingModule}/lessons', [TrainingController::class, 'storeLesson']);
    Route::patch('training-lessons/{trainingLesson}', [TrainingController::class, 'updateLesson']);
    Route::delete('training-lessons/{trainingLesson}', [TrainingController::class, 'destroyLesson']);
    Route::get('training-lessons/{trainingLesson}/viewers', [TrainingController::class, 'viewers']);
    Route::post('training-lessons/{trainingLesson}/progress', [TrainingController::class, 'recordProgress']);

    Route::get('notifications', [NotificationController::class, 'index']);
    Route::patch('notifications/{notification}/read', [NotificationController::class, 'markRead']);
    Route::post('notifications/read-all', [NotificationController::class, 'markAllRead']);
    Route::delete('notifications/{notification}', [NotificationController::class, 'destroy']);
    Route::get('notification-preferences', [NotificationPreferenceController::class, 'show']);
    Route::patch('notification-preferences', [NotificationPreferenceController::class, 'update']);

    Route::middleware('role:admin,company')->group(function () {
        Route::get('coupon-earnings', [CouponEarningController::class, 'index']);
        Route::post('coupon-earnings', [CouponEarningController::class, 'store']);
        Route::get('coupons/options', [CreatorCouponController::class, 'options']);
        Route::post('coupons', [CreatorCouponController::class, 'store']);
        Route::patch('coupons/{creatorCoupon}', [CreatorCouponController::class, 'update']);
        Route::delete('coupons/{creatorCoupon}', [CreatorCouponController::class, 'destroy']);
        Route::post('coupons/{creatorCoupon}/change-request/approve', [CreatorCouponController::class, 'approveChange']);
        Route::post('coupons/{creatorCoupon}/change-request/reject', [CreatorCouponController::class, 'rejectChange']);
        Route::post('creator-programs', [CreatorProgramController::class, 'store']);
        Route::patch('creator-programs/{creatorProgram}', [CreatorProgramController::class, 'update']);
        Route::delete('creator-programs/{creatorProgram}', [CreatorProgramController::class, 'destroy']);
        Route::post('creator-programs/{creatorProgram}/publish', [CreatorProgramController::class, 'publish']);
        Route::post('creator-programs/{creatorProgram}/disable', [CreatorProgramController::class, 'disable']);
        Route::post('creator-programs/{creatorProgram}/levels', [CreatorProgramController::class, 'storeLevel']);
        Route::patch('creator-programs/{creatorProgram}/levels/{level}', [CreatorProgramController::class, 'updateLevel']);
        Route::delete('creator-programs/{creatorProgram}/levels/{level}', [CreatorProgramController::class, 'destroyLevel']);
        Route::post('creator-programs/{creatorProgram}/levels/{level}/categories', [CreatorProgramController::class, 'storeCategory']);
        Route::patch('creator-programs/{creatorProgram}/levels/{level}/categories/{category}', [CreatorProgramController::class, 'updateCategory']);
        Route::delete('creator-programs/{creatorProgram}/levels/{level}/categories/{category}', [CreatorProgramController::class, 'destroyCategory']);
        Route::post('creator-programs/{creatorProgram}/criteria', [CreatorProgramController::class, 'storeCriterion']);
        Route::patch('creator-programs/{creatorProgram}/criteria/{criterion}', [CreatorProgramController::class, 'updateCriterion']);
        Route::delete('creator-programs/{creatorProgram}/criteria/{criterion}', [CreatorProgramController::class, 'destroyCriterion']);
        Route::get('creator-programs/{creatorProgram}/invite-candidates', [CreatorProgramController::class, 'inviteCandidates']);
        Route::post('creator-programs/{creatorProgram}/members', [CreatorProgramController::class, 'storeMember']);
        Route::patch('creator-programs/{creatorProgram}/invites/{invite}', [CreatorProgramController::class, 'negotiateInvite']);
        Route::patch('creator-programs/{creatorProgram}/members/{creator}', [CreatorProgramController::class, 'updateMember']);
        Route::delete('creator-programs/{creatorProgram}/members/{creator}', [CreatorProgramController::class, 'destroyMember']);
        Route::put('creator-programs/{creatorProgram}/members/{creator}/metrics', [CreatorProgramController::class, 'saveMetrics']);
        Route::post('creator-programs/{creatorProgram}/hashtag-sync', [CreatorProgramController::class, 'syncHashtags'])->middleware('throttle:metrics-sync');
        Route::get('creator-programs/{creatorProgram}/hashtag-sync', [CreatorProgramController::class, 'hashtagSyncStatus'])->middleware('throttle:metrics-sync-status');
        Route::get('creator-groups', [CreatorGroupController::class, 'index']);
        Route::post('creator-groups', [CreatorGroupController::class, 'store']);
        Route::patch('creator-groups/{creatorGroup}', [CreatorGroupController::class, 'update']);
        Route::delete('creator-groups/{creatorGroup}', [CreatorGroupController::class, 'destroy']);
        Route::post('creator-groups/{creatorGroup}/members', [CreatorGroupController::class, 'attachMember']);
        Route::delete('creator-groups/{creatorGroup}/members/{creator}', [CreatorGroupController::class, 'detachMember']);
        Route::put('creator-groups/{creatorGroup}/members/{creator}/evaluation', [CreatorGroupController::class, 'evaluate']);
        Route::patch('companies/{company}/level-program', [CreatorGroupController::class, 'updateProgram']);
        Route::post('companies/{company}/level-program/apply', [CreatorGroupController::class, 'applyProgram']);
        Route::post('creators', [CreatorController::class, 'store']);
        Route::post('campaigns', [CampaignController::class, 'store']);
        Route::patch('campaigns/{campaign}', [CampaignController::class, 'update']);
        Route::get('shipping-senders', [ShippingLabelController::class, 'index']);
        Route::put('campaigns/{campaign}/shipping-sender', [ShippingLabelController::class, 'update']);
        Route::get('campaigns/{campaign}/shipping-labels', [ShippingLabelController::class, 'download']);
        Route::post('barter-shipments', [BarterShipmentController::class, 'store']);
        Route::put('barter-shipments/{barterShipment}', [BarterShipmentController::class, 'updateStandalone']);
        Route::post('barter-shipments/{barterShipment}/refresh', [BarterShipmentController::class, 'refreshStandalone'])->middleware('throttle:30,1');
        Route::put('campaign-creators/{campaignCreator}/barter-shipment', [BarterShipmentController::class, 'update']);
        Route::post('campaign-creators/{campaignCreator}/barter-shipment/refresh', [BarterShipmentController::class, 'refresh'])->middleware('throttle:30,1');
        Route::post('recurring-contracts', [RecurringContractController::class, 'store']);
        Route::patch('recurring-contracts/{recurringContract}', [RecurringContractController::class, 'update']);
        Route::post('recurring-contracts/{recurringContract}/creators', [RecurringContractController::class, 'attachCreator']);
        Route::post('recurring-contracts/{recurringContract}/generate-month-demands', [RecurringContractController::class, 'generateMonthDemands']);
        Route::delete('recurring-contracts/{recurringContract}/creators/{recurringContractCreator}', [RecurringContractController::class, 'detachCreator']);
        Route::post('recurring-contracts/{recurringContract}/items', [RecurringContractController::class, 'storeItem']);
        Route::delete('content-planning-items/{contentPlanningItem}', [RecurringContractController::class, 'destroyItem']);
        Route::delete('campaigns/{campaign}', [CampaignController::class, 'destroy']);
        Route::delete('recurring-contracts/{recurringContract}', [RecurringContractController::class, 'destroy']);
        Route::post('creators/{creator}/landing-origins', [CreatorController::class, 'attachLandingOrigin']);
        Route::delete('creators/{creator}/landing-origins/{signup}', [CreatorController::class, 'detachLandingOrigin']);
        Route::post('creators/{creator}/approve', [CreatorController::class, 'approve']);
        Route::post('creators/{creator}/reject', [CreatorController::class, 'reject']);
        Route::post('creators/{creator}/restore', [CreatorController::class, 'restore']);
        Route::post('companies/{company}/invite-code', [CompanyController::class, 'rotateInviteCode']);
        Route::get('companies/{company}/landings', [CompanyLandingController::class, 'index']);
        Route::post('companies/{company}/landings', [CompanyLandingController::class, 'store']);
        Route::get('companies/{company}/landings/{landing}', [CompanyLandingController::class, 'showOne']);
        Route::patch('companies/{company}/landings/{landing}', [CompanyLandingController::class, 'updateOne']);
        Route::post('companies/{company}/landings/{landing}/publish', [CompanyLandingController::class, 'publishOne']);
        Route::post('companies/{company}/landings/{landing}/disable', [CompanyLandingController::class, 'disableOne']);
        Route::get('companies/{company}/landing', [CompanyLandingController::class, 'show']);
        Route::patch('companies/{company}/landing', [CompanyLandingController::class, 'update']);
        Route::post('companies/{company}/landing/publish', [CompanyLandingController::class, 'publish']);
        Route::post('companies/{company}/landing/disable', [CompanyLandingController::class, 'disable']);
        Route::get('companies/{company}/landing/signups', [CompanyLandingController::class, 'signups']);
        Route::get('companies/{company}/landing/signups/{signup}', [CompanyLandingController::class, 'showSignup']);
        Route::patch('companies/{company}/landing/signups/{signup}', [CompanyLandingController::class, 'updateSignup']);
    });

    Route::middleware('role:admin')->group(function () {
        Route::patch('creator-programs/{creatorProgram}/landing', [CreatorProgramController::class, 'updateLanding']);
        Route::post('creator-programs/{creatorProgram}/landing/publish', [CreatorProgramController::class, 'publishLanding']);
        Route::post('creator-programs/{creatorProgram}/landing/disable', [CreatorProgramController::class, 'disableLanding']);
        Route::middleware('permission:companies.moderate')->group(function () {
            Route::post('companies', [CompanyController::class, 'store']);
            Route::post('companies/{company}/approve', [CompanyController::class, 'approve']);
            Route::post('companies/{company}/reject', [CompanyController::class, 'reject']);
        });

        Route::middleware('permission:campaigns.assign')->group(function () {
            Route::post('campaigns/{campaign}/assign', [CampaignController::class, 'assign']);
            Route::delete('campaign-creators/{campaignCreator}', [CampaignController::class, 'destroyParticipation']);
        });

        Route::middleware('permission:users.manage')->group(function () {
            Route::get('users', [UserController::class, 'index']);
            Route::post('users', [UserController::class, 'store']);
            Route::patch('users/{user}', [UserController::class, 'update']);
            Route::post('users/{user}/companies', [UserController::class, 'attachCompany']);
            Route::delete('users/{user}/companies/{company}', [UserController::class, 'detachCompany']);
            Route::delete('users/{user}', [UserController::class, 'destroy']);
            Route::get('admin-users', [AdminUserController::class, 'index']);
            Route::post('admin-users', [AdminUserController::class, 'store']);
            Route::delete('admin-users/{adminUser}', [AdminUserController::class, 'destroy']);
            Route::post('companies/{company}/users', [CompanyController::class, 'storeUser']);
            Route::patch('companies/{company}/users/{companyUser}', [CompanyController::class, 'updateUser']);
            Route::delete('companies/{company}/users/{companyUser}', [CompanyController::class, 'destroyUser']);
            Route::post('creators/{creator}/password', [CreatorController::class, 'updatePassword']);
            Route::delete('creators/{creator}', [CreatorController::class, 'destroy']);
        });

        Route::middleware('permission:campaigns.approve_agency')->group(function () {
            Route::post('campaigns/{campaign}/approve-agency', [CampaignController::class, 'approveAgency']);
            Route::post('recurring-contracts/{recurringContract}/approve-agency', [RecurringContractController::class, 'approveAgency']);
        });

        Route::middleware('permission:logs.view')->group(function () {
            Route::get('activity-logs', [ActivityLogController::class, 'index']);
        });

        Route::middleware('permission:mail.manage')->group(function () {
            Route::get('mail/templates', [MailTemplateController::class, 'index']);
            Route::get('mail/templates/{mailTemplate}', [MailTemplateController::class, 'show']);
            Route::patch('mail/templates/{mailTemplate}', [MailTemplateController::class, 'update']);
            Route::post('mail/templates/{mailTemplate}/restore', [MailTemplateController::class, 'restore']);
            Route::post('mail/templates/{mailTemplate}/preview', [MailTemplateController::class, 'preview']);
            Route::post('mail/templates/{mailTemplate}/test', [MailTemplateController::class, 'test']);
            Route::get('mail/settings', [MailTemplateController::class, 'settings']);
            Route::patch('mail/settings', [MailTemplateController::class, 'updateSettings']);
            Route::get('mail/messages', [MailMessageController::class, 'index']);
        });

        Route::get('storefront/settings', [CreatorStorefrontController::class, 'settings']);
        Route::patch('storefront/settings', [CreatorStorefrontController::class, 'updateSettings']);
        Route::get('storefront/overview', [CreatorStorefrontController::class, 'overview']);
    });
});
